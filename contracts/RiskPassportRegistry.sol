// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import "@openzeppelin/contracts/utils/cryptography/EIP712.sol";

/// @notice Opt-in ME EVM testnet demonstration. Scores use tenths of a point.
/// Both the issuer and subject approve each snapshot. Public history is permanent.
contract RiskPassportRegistry is EIP712 {
    enum Status { Missing, Active, Expired, Revoked }
    struct Entry {
        uint64 version;
        uint64 observedBlock;
        uint64 validUntil;
        uint16 score;
        uint8 coverage;
        bool revoked;
        bytes32 digest;
    }

    address public immutable issuer;
    bytes32 public constant MODEL = keccak256("rp-behavior/2:synthetic-testnet");
    bytes32 private constant CONSENT = keccak256(
        "ScoreConsent(address subject,address issuer,bytes32 model,uint64 version,uint64 observedBlock,uint64 validUntil,uint16 score,uint8 coverage,bytes32 digest)"
    );
    mapping(address => Entry) private entries;

    error WrongChain();
    error Unauthorized();
    error BadSnapshot();
    error StaleVersion();
    error Closed();

    event Published(address indexed subject, uint64 indexed version, bytes32 indexed digest,
                    uint16 score, uint8 coverage, uint64 observedBlock, uint64 validUntil);
    event Revoked(address indexed subject, uint64 indexed version, bytes32 indexed digest);

    constructor() EIP712("Risk Passport Testnet", "1") {
        if (block.chainid != 400) revert WrongChain();
        issuer = msg.sender;
    }

    function publish(address subject, Entry calldata next, bytes calldata consent) external {
        if (msg.sender != issuer) revert Unauthorized();
        Entry storage old = entries[subject];
        if (old.revoked) revert Closed();
        if (next.version != old.version + 1) revert StaleVersion();
        if (subject == address(0) || next.revoked || next.score > 1000 ||
            next.coverage < 70 || next.coverage > 100 || next.digest == bytes32(0) ||
            next.digest == old.digest || next.observedBlock <= old.observedBlock ||
            next.observedBlock > block.number || next.validUntil <= block.timestamp ||
            next.validUntil > block.timestamp + 7 days) revert BadSnapshot();
        bytes32 message = keccak256(abi.encode(CONSENT, subject, issuer, MODEL, next.version,
            next.observedBlock, next.validUntil, next.score, next.coverage, next.digest));
        if (ECDSA.recover(_hashTypedDataV4(message), consent) != subject) revert Unauthorized();
        entries[subject] = next;
        emit Published(subject, next.version, next.digest, next.score, next.coverage,
                       next.observedBlock, next.validUntil);
    }

    /// @notice Terminal for this test subject. No reactivation by replaying a consent.
    function revoke(address subject, uint64 version) external {
        if (msg.sender != issuer && msg.sender != subject) revert Unauthorized();
        Entry storage entry = entries[subject];
        if (entry.version == 0 || entry.version != version) revert StaleVersion();
        if (entry.revoked) revert Closed();
        entry.revoked = true;
        emit Revoked(subject, version, entry.digest);
    }

    /// @notice Inactive entries never return a usable score. Always check status.
    function lookup(address subject) public view returns (Entry memory entry, Status status) {
        entry = entries[subject];
        if (entry.version == 0) return (entry, Status.Missing);
        if (entry.revoked) status = Status.Revoked;
        else if (block.timestamp >= entry.validUntil) status = Status.Expired;
        else return (entry, Status.Active);
        entry.score = 0;
    }

    function verify(address subject, uint64 version, bytes32 digest) external view returns (bool) {
        (Entry memory e, Status state) = lookup(subject);
        return state == Status.Active && e.version == version && e.digest == digest;
    }
}
