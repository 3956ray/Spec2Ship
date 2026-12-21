// Select the pinned testnet before the SDK, quote and receipt modules load.
process.env.RP_HARBOR_PROFILE='me-testnet-v1'
const {main}=await import('./buyer.mjs')
try{
  if(!['pay','sign','current','resume'].includes(process.argv[2]))throw Error('Unknown operation')
  await main()
}catch(e){
  console.error('ME checkout incomplete. Check the original order and resume without paying again.',e.code||e.name,e.status||'')
  process.exitCode=1
}
