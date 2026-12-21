// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

/// @dev Local fixture. One exact native-currency instruction, funded by A at creation.
contract DemoPayment {
    address public immutable owner;
    address public immutable executor;
    address payable public immutable recipient;
    uint256 public immutable amount;
    uint256 public immutable deadline;
    bool public paid;

    event Ordered(address indexed owner, address indexed executor, address recipient, uint256 amount, uint256 deadline);
    event Delivered(address indexed executor, address indexed recipient, uint256 amount);

    constructor(address agent, address payable payee, uint256 deadlineHeight) payable {
        require(msg.value > 0 && agent != address(0) && payee != address(0) && deadlineHeight > block.number);
        owner = msg.sender;
        executor = agent;
        recipient = payee;
        amount = msg.value;
        deadline = deadlineHeight;
        emit Ordered(msg.sender, agent, payee, msg.value, deadlineHeight);
    }

    function execute() external {
        require(msg.sender == executor && !paid && block.number <= deadline);
        paid = true;
        (bool success,) = recipient.call{value: amount}("");
        require(success);
        emit Delivered(msg.sender, recipient, amount);
    }
}
