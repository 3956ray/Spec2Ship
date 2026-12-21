// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;
import "./InstitutionRegistry.sol";
import "@openzeppelin/contracts/security/ReentrancyGuard.sol";
import "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";

interface AssessmentConsumer {
    function onAssessment(uint256 requestId, uint32 version, bytes32 digest, uint8 outcome) external;
}

/// No borrower, detailed evidence or numeric score is sent in clear text.
/// Outcome: 0 unavailable, 1 below threshold, 2 threshold met.
contract AssessmentOracle is ReentrancyGuard {
    using SafeERC20 for IERC20;
    uint256 public constant PRICE = 10_000;
    uint8 public constant MINIMUM = 90;
    InstitutionRegistry public immutable registry;
    IERC20 public immutable token;
    address public immutable issuer;
    address public immutable merchant;
    uint256 public count;
    struct Request {
        address consumer;
        uint64 epoch;
        address payer;
        uint64 deadline;
        uint64 openedBlock;
        uint64 monitorUntil;
        uint64 height;
        uint64 checkedAt;
        uint64 validUntil;
        uint32 version;
        uint8 outcome;
        bool refunded;
        uint32 charges;
        bytes32 digest;
        bytes32 ticket;
    }
    mapping(uint256 => Request) private jobs;
    mapping(address => mapping(uint64 => uint32)) public used;
    mapping(bytes32 => bool) public spent;
    mapping(uint256 => bytes) public sealedInput;
    event Requested(uint256 indexed id, address indexed consumer, bytes32 ticket);
    event Paid(uint256 indexed id, address indexed payer, uint256 amount, uint32 charge);
    event Delivered(uint256 indexed id, uint32 version, bytes32 digest, uint8 outcome);
    event Monitoring(uint256 indexed id, uint64 until);
    event Refunded(uint256 indexed id);

    constructor(InstitutionRegistry directory, IERC20 asset, address signer, address recipient) {
        require(block.chainid == 400 && address(asset).code.length > 0 && address(directory).code.length > 0);
        require(signer != address(0) && recipient != address(0));
        registry = directory;
        token = asset;
        issuer = signer;
        merchant = recipient;
    }

    function _bill(uint256 id, Request storage r, address dest) private {
        InstitutionRegistry.Mandate memory m = registry.mandate(msg.sender);
        require(m.epoch == r.epoch && block.timestamp < m.until && m.payer == r.payer);
        require(++used[msg.sender][m.epoch] <= m.units);
        token.safeTransferFrom(r.payer, dest, PRICE);
        emit Paid(id, r.payer, PRICE, ++r.charges);
    }

    function requestAssessment(bytes32 ticket, bytes calldata box) external nonReentrant returns (uint256 id) {
        InstitutionRegistry.Mandate memory m = registry.mandate(msg.sender);
        require(block.timestamp + 30 minutes < m.until && msg.sender.code.length > 0);
        require(ticket != 0 && box.length >= 100 && box.length <= 512);
        bytes32 ref = keccak256(abi.encode(msg.sender,ticket));
        require(!spent[ref]);
        spent[ref] = true;
        id = ++count;
        Request storage r = jobs[id];
        r.consumer = msg.sender;
        r.epoch = m.epoch;
        r.payer = m.payer;
        r.deadline = uint64(block.timestamp + 30 minutes);
        r.ticket = ticket;
        r.openedBlock = uint64(block.number);
        sealedInput[id] = box;
        emit Requested(id,msg.sender,ticket);
        _bill(id,r,address(this));
    }

    function getRequestStatus(uint256 id) external view returns (Request memory) { return jobs[id]; }
    function verifyAssessment(uint256 id, bytes32 digest) public view returns (bool) {
        Request storage r = jobs[id];
        return r.outcome != 0 && r.digest == digest && block.timestamp < r.validUntil &&
            registry.active(r.consumer,r.epoch);
    }

    function fulfillAssessment(uint256 id, uint32 version, bytes32 digest, uint64 height, uint64 checkedAt,
                               uint8 outcome) external nonReentrant {
        Request storage r = jobs[id];
        require(msg.sender == issuer && registry.active(r.consumer,r.epoch) && !r.refunded);
        require(version == r.version + 1 && outcome <= 2 && digest != 0 && digest != r.digest);
        require(height > r.height && checkedAt > r.checkedAt && checkedAt <= block.timestamp);
        require(block.timestamp < checkedAt + 10 minutes);
        require(block.timestamp < (version == 1 ? r.deadline : r.monitorUntil));
        r.height = height;
        r.checkedAt = checkedAt;
        r.validUntil = checkedAt + 1 hours;
        r.version = version;
        r.outcome = outcome;
        r.digest = digest;
        // A failed consumer call rolls back both the callback and settlement.
        AssessmentConsumer(r.consumer).onAssessment{gas:150000}(id, version, digest, outcome);
        if (version == 1) {
            if (outcome == 0) _refund(id,r);
            else token.safeTransfer(merchant,PRICE);
        }
        emit Delivered(id,version,digest,outcome);
    }

    function _refund(uint256 id, Request storage r) private {
        r.refunded = true;
        token.safeTransfer(r.payer,PRICE);
        emit Refunded(id);
    }
    function refund(uint256 id) external nonReentrant {
        Request storage r = jobs[id];
        require(r.consumer != address(0) && r.version == 0 && !r.refunded);
        require(block.timestamp >= r.deadline || !registry.active(r.consumer,r.epoch));
        _refund(id,r);
    }

    function subscribeMonitoring(uint256 id, uint64 expectedUntil) external nonReentrant {
        Request storage r = jobs[id];
        require(msg.sender == r.consumer && r.version > 0 && !r.refunded && expectedUntil == r.monitorUntil);
        uint64 start = r.monitorUntil > block.timestamp ? r.monitorUntil : uint64(block.timestamp);
        uint64 until = start + 1 days;
        require(until <= registry.mandate(msg.sender).until);
        r.monitorUntil = until;
        _bill(id,r,merchant);
        emit Monitoring(id,until);
    }
    function cancelMonitoring(uint256 id) external nonReentrant {
        Request storage r = jobs[id];
        require(msg.sender == r.consumer && r.monitorUntil > block.timestamp);
        r.monitorUntil = uint64(block.timestamp);
        emit Monitoring(id,r.monitorUntil);
    }
}
