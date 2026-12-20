// Audited adapter scopes. These public test deployments are not aliases for mainnet.
export const hub='https://beta-hub-1317.explorer-testnet.me';
export const evm='https://beta-hub-8545.explorer-testnet.me';
export const network='mechain_400-1';
export const rillo='me170zs9ujpen38ht74f3f2rwh8d9ssz2gzw88xzwl46rjkq6438ejqnn92cu';
export const accounts=Object.freeze({
  agent:'me15703aqlkxhv93uacfez403hwzpn5y2883aaplt',
  rillo:'me1awqtc9tju3lga57xv3cp9z0xxzx3zzvg343lj4',
  keeper:'me1vme9jyxeafgqksryhs0z7kqrm4l6ev3plnrcse'
});
export const vault='0x660d0E2046A8c76e05C742BB55405cf84b98453b';
export const application='0x091966940a4c8e4B726a573305D0A5F68bfbbF3C';
export const payments=Object.freeze([
  "0xdfdb543611ee60a24d6e73eda616a23d76e8dffe45f395b4fbde91abe3ebe9e5",
  "0x7294b82e31ef2733751aabef60acdb848b55678da9e17f0c544f1224b558bbb6",
  "0x670031357cdc79f3c3e3ae307655e137bb468c3f19226707ce97c6e75a8c5940"
]);
export function check(ok,message){if(!ok)throw Error(message)}
export const idFor=i=>'T'+String(i+1).padStart(2,'0');
export const hubLink=tx=>'https://www.explorer-testnet.me/en-US/transactions/'+tx+'?netType=hub';
