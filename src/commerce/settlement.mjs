import {getAddress} from 'ethers'

// One currency per database schema. Never infer a token from an HTTP request.
// Only the isolated ME runner selects the alternate profile, before importing
// the order, ledger, SDK and receipt code. Hosted Base orders stay on Base.
const token=process.env.RP_ME_TEST_TOKEN
if(token!==undefined&&(!/^rp25me_[a-f0-9]{16}$/.test(process.env.RP_SCHEMA??'')||
    !/^0x[a-fA-F0-9]{40}$/.test(token)||BigInt(token)===0n||process.env.RENDER_EXTERNAL_URL))
  throw Error('The ME payment test requires an isolated local ledger and a pinned token.')
export const settlement=Object.freeze(token?{
  chainId:400,network:'eip155:400',asset:getAddress(token),name:'Risk Passport Test',version:'1',symbol:'RPTEST'
}:{
  chainId:84532,network:'eip155:84532',asset:'0x036CbD53842c5426634e7929541eC2318f3dCF7e',name:'USDC',version:'2',symbol:'USDC'
})
