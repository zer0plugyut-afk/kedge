import { Keypair } from "@solana/web3.js";
import bs58 from "bs58"; import nacl from "tweetnacl"; import { readFileSync } from "node:fs"; import { randomBytes } from "node:crypto";
const BASE="https://kedge-production.up.railway.app";
const kp=Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync("/workspace/kedge-confidential-test/wallet.json","utf8"))));
const wallet=kp.publicKey.toBase58();
const VERBS={"save-guard":"save your guard settings","open-position":"open a paper position"};
const signed=(action,payload)=>{const message=[`Kedge (Solana devnet) asks you to sign this to ${VERBS[action]}.`,"It moves no funds and costs nothing.","",`Action: ${action}`,`Wallet: ${wallet}`,`Payload: ${JSON.stringify(payload)}`,`Nonce: ${randomBytes(16).toString("hex")}`,`Issued: ${new Date().toISOString()}`].join("\n");return {message,signature:bs58.encode(nacl.sign.detached(new TextEncoder().encode(message),kp.secretKey))};};
async function api(p,b){const r=await fetch(BASE+p,b?{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(b)}:{});const j=await r.json().catch(()=>({}));if(!r.ok)throw new Error(p+": "+(j.error??r.status));return j;}
const [shadow, lev, margin] = process.argv.slice(2).map(Number);
if (lev) console.log("opened", (await api("/api/positions", signed("open-position",{market:"FARTCOIN",side:"long",leverage:lev,margin}))).id);
const guard={enabled:true,warnHealth:50,triggerHealth:30,maxLiqProbability:0.15,horizonMin:60,targetHealth:55,maxTopUp:5,dailyCap:5,cooldownMin:30,sourceChain:"near-testnet",fundingSource:"reserve",fallbackToReserve:true,evmAddress:null,evmAllowanceCap:50,shadowPct:shadow,confidential:true};
console.log("guard", (await api("/api/guard", signed("save-guard",guard))).guard.confidential);
const a=await api(`/api/account/${wallet}`);
for(const p of a.positions.filter(p=>p.closed_at===null)) console.log(p.id,p.margin,`${(p.size*p.entry/p.margin).toFixed(1)}x`,p.live?.decision.action,p.live?.assessment.health.toFixed(1),p.live?.decision.reasons.join(" ").slice(0,200));
