import {getAddress} from 'ethers'

import {meTestnet} from './me-testnet.mjs'

// New orders use exactly one pinned asset. A request can never select a token.
export const hostedME=process.env.RP_HARBOR_PROFILE==='me-testnet-v1'
if(process.env.RP_HARBOR_PROFILE!==undefined&&!hostedME)throw Error('Unknown checkout profile')
const token=process.env.RP_ME_TEST_TOKEN
if(token!==undefined&&(hostedME||!/^rp25me_[a-f0-9]{16}$/.test(process.env.RP_SCHEMA??'')||
    !/^0x[a-fA-F0-9]{40}$/.test(token)||BigInt(token)===0n||process.env.RENDER_EXTERNAL_URL))
  throw Error('The ME payment test requires an isolated local ledger and a pinned token.')
export const settlement=Object.freeze(hostedME||token?{
  chainId:400,network:'eip155:400',asset:hostedME?meTestnet.asset:getAddress(token),name:'Risk Passport Test',version:'1',symbol:'RPTEST'
}:{
  chainId:84532,network:'eip155:84532',asset:'0x036CbD53842c5426634e7929541eC2318f3dCF7e',name:'USDC',version:'2',symbol:'USDC'
})
