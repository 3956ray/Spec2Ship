// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import "./RiskPassportRegistry.sol";

/// @notice A read-only policy with optional audit events. No money or credit lines.
contract LendingProtocolDemo {
    enum Decision { Unavailable, BelowThreshold, MeetsThreshold }
    RiskPassportRegistry public immutable registry;
    uint16 public constant THRESHOLD = 900;
    event Checked(address indexed subject, uint64 indexed version, bytes32 indexed digest, Decision decision);

    constructor(RiskPassportRegistry source) {
        require(block.chainid == 400 && address(source).code.length != 0, "Invalid source");
        require(source.issuer() == msg.sender &&
            source.MODEL() == keccak256("rp-behavior/2:synthetic-testnet"), "Unexpected issuer or model");
        registry = source;
    }

    function evaluate(address subject, uint64 version, bytes32 digest) public view returns (Decision) {
        if (!registry.verify(subject, version, digest)) return Decision.Unavailable;
        (RiskPassportRegistry.Entry memory e,) = registry.lookup(subject);
        return e.score >= THRESHOLD ? Decision.MeetsThreshold : Decision.BelowThreshold;
    }

    /// @notice Emit the result for this specific transaction. Never rely on a past event as current permission.
    function check(address subject, uint64 version, bytes32 digest) external returns (Decision decision) {
        decision = evaluate(subject, version, digest);
        emit Checked(subject, version, digest, decision);
    }
}
