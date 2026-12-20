import {Interface} from 'ethers';
const fields='uint256 agentId,address agentSigner,address asset,bytes32 payeeId,uint64 payeeVersion,address proposedRecipient,uint256 amount,uint256 nonce,uint256 deadline,uint64 policyVersion,bytes32 purposeHash';
export const types={PaymentIntent:fields.split(',').map(s=>{const [type,name]=s.split(' ');return {name,type}})};
export const abi=new Interface([
  'function requestPayment(('+fields+') intent,bytes signature)',
  'event PaymentDecisionContext(bytes32 indexed requestHash,bytes32 indexed payeeId,address recordedPayout,uint64 payeeVersion,bool payeeActive,uint64 policyVersion)',
  'event PaymentDenied(bytes32 indexed requestHash,uint256 indexed agentId,uint16 reasonCode)',
  'event PaymentExecuted(bytes32 indexed requestHash,bytes32 indexed payeeId,address payout,uint256 amount)',
  'event PaymentHeld(bytes32 indexed requestHash,uint256 indexed agentId,uint256 amount,uint256 deadline)',
  'event AgentRegistered(uint256 indexed agentId,address indexed owner,address indexed vault,address signer)',
  'event AgentRevoked(uint256 indexed agentId)',
  'function passportRegistry() view returns(address)',
  'function getMandate(uint256) view returns(address owner,address vault,address signer,uint64 expiresAt,bool revoked,bytes32 issuerId,uint64 epoch,bytes32 claimHash,uint64 enrolledPolicyVersion)'
]);
