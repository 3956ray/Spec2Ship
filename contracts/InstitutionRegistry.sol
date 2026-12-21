// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

/// Testnet operator approves a known consumer, its treasury and its spending limit.
/// A new mandate invalidates every request and delegation from the old epoch.
contract InstitutionRegistry {
    struct Mandate {
        bytes32 org;
        address payer;
        uint64 epoch;
        uint64 until;
        uint32 units;
    }
    address public immutable admin;
    mapping(address => Mandate) private mandates;
    event Mandated(address indexed consumer, bytes32 indexed org, uint64 epoch, address payer, uint64 until, uint32 units);

    constructor() {
        require(block.chainid == 400);
        admin = msg.sender;
    }
    function grant(address consumer, bytes32 org, address payer, uint64 until, uint32 units) external {
        require(msg.sender == admin && consumer.code.length > 0);
        require(org != 0 && payer != address(0) && units > 0);
        require(until > block.timestamp && until <= block.timestamp + 28 days);
        uint64 epoch = mandates[consumer].epoch + 1;
        mandates[consumer] = Mandate(org, payer, epoch, until, units);
        emit Mandated(consumer, org, epoch, payer, until, units);
    }
    function revoke(address consumer) external {
        Mandate storage m = mandates[consumer];
        require(msg.sender == admin && m.until != 0);
        m.epoch++;
        m.until = 0;
        emit Mandated(consumer, m.org, m.epoch, m.payer, 0, 0);
    }
    function mandate(address consumer) external view returns (Mandate memory) { return mandates[consumer]; }
    function active(address consumer, uint64 epoch) external view returns (bool) {
        Mandate storage m = mandates[consumer];
        return epoch == m.epoch && block.timestamp < m.until;
    }
}
