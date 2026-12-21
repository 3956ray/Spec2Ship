// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;
import "./RiskPassportFeed.sol";

/// @notice Read-only policy example. No funds or credit limits.
contract LendingFeed {
    RiskPassportFeed public immutable registry;
    uint16 public constant MIN_TENTHS = 900;

    constructor(RiskPassportFeed source) {
        require(block.chainid == 400 && address(source).code.length > 0);
        registry = source;
    }

    function evaluate(address subject, bytes32 digest) external view returns (bool verified, bool meets) {
        verified = registry.verify(subject, digest);
        meets = verified && registry.getScore(subject) >= MIN_TENTHS;
    }

    /// @notice Only for the public test report. Never accepts a borrower address.
    function evaluateReport(bytes32 digest) external view returns (bool verified, bool meets) {
        bytes32 key = registry.REPORT();
        RiskPassportFeed.Record memory r = registry.lookup(key);
        verified = registry.state(key) == 1 && r.digest == digest;
        meets = verified && r.tenths >= MIN_TENTHS;
    }
}
