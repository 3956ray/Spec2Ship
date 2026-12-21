// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;
import "./AssessmentOracle.sol";

/// Example consumer. The treasury can delegate bounded purchases to one agent.
/// This sample never issues loans. Always check freshness at the point of use.
contract InstitutionalLender is AssessmentConsumer {
    AssessmentOracle public immutable oracle;
    InstitutionRegistry public immutable registry;
    address public agent;
    uint64 public agentEpoch;
    uint32 public remaining;
    uint256 public latest;
    struct Result { bytes32 digest; uint32 version; uint8 outcome; }
    mapping(uint256 => Result) public results;
    mapping(uint256 => bool) public requested;
    event AgentChanged(address indexed agent, uint64 epoch, uint32 limit);
    event Received(uint256 indexed id, uint32 version, bytes32 digest, uint8 outcome);

    constructor(AssessmentOracle service) {
        require(block.chainid == 400);
        oracle = service;
        registry = service.registry();
    }
    function delegate(address who, uint32 limit) external {
        InstitutionRegistry.Mandate memory m = registry.mandate(address(this));
        require(msg.sender == m.payer && block.timestamp < m.until);
        agent = who;
        agentEpoch = m.epoch;
        remaining = limit;
        emit AgentChanged(who,m.epoch,limit);
    }
    function _authorize() private {
        InstitutionRegistry.Mandate memory m = registry.mandate(address(this));
        require(block.timestamp < m.until);
        if (msg.sender != m.payer) {
            require(msg.sender == agent && agentEpoch == m.epoch && remaining > 0);
            remaining--;
        }
    }
    function requestAssessment(bytes32 ticket, bytes calldata box) external returns (uint256 id) {
        _authorize();
        id = oracle.requestAssessment(ticket,box);
        requested[id] = true;
        latest = id;
    }
    function subscribeMonitoring(uint256 id, uint64 expectedUntil) external {
        _authorize();
        oracle.subscribeMonitoring(id,expectedUntil);
    }
    function cancelMonitoring(uint256 id) external {
        require(msg.sender == registry.mandate(address(this)).payer);
        oracle.cancelMonitoring(id);
    }
    function onAssessment(uint256 id, uint32 version, bytes32 digest, uint8 outcome) external {
        require(msg.sender == address(oracle) && requested[id] && results[id].version + 1 == version);
        results[id] = Result(digest,version,outcome);
        emit Received(id,version,digest,outcome);
    }
    function evaluate(uint256 id) external view returns (bool verified, bool meets) {
        Result memory r = results[id];
        verified = oracle.verifyAssessment(id,r.digest);
        meets = verified && r.outcome == 2;
    }
}
