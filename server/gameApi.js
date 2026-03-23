/**
 * Official Game API Service
 * MLBB:    Register at https://developer.moonton.com/
 * Genshin: Register at https://developer.hoyoverse.com/
 * Both run in SIMULATION MODE until real credentials are set in .env
 */
const axios  = require('axios');
const crypto = require('crypto');

const MLBB_PACKAGES = [
  { id:'mlbb_11',   gems:11,   bonus:0,   priceINR:19,   productCode:'MC_WEEKLY_11'  },
  { id:'mlbb_56',   gems:56,   bonus:0,   priceINR:99,   productCode:'MC_56'         },
  { id:'mlbb_112',  gems:112,  bonus:0,   priceINR:189,  productCode:'MC_112',  popular:true },
  { id:'mlbb_336',  gems:336,  bonus:10,  priceINR:559,  productCode:'MC_336'        },
  { id:'mlbb_570',  gems:570,  bonus:30,  priceINR:949,  productCode:'MC_570'        },
  { id:'mlbb_1688', gems:1688, bonus:100, priceINR:2799, productCode:'MC_1688'       },
];

const GENSHIN_PACKAGES = [
  { id:'gi_60',     gems:60,   bonus:0,    priceINR:79,   productCode:'GC_60'              },
  { id:'gi_300',    gems:300,  bonus:30,   priceINR:389,  productCode:'GC_300',  popular:true },
  { id:'gi_980',    gems:980,  bonus:110,  priceINR:1249, productCode:'GC_980'             },
  { id:'gi_1980',   gems:1980, bonus:260,  priceINR:2499, productCode:'GC_1980'            },
  { id:'gi_3280',   gems:3280, bonus:600,  priceINR:4099, productCode:'GC_3280'            },
  { id:'gi_6480',   gems:6480, bonus:1600, priceINR:7999, productCode:'GC_6480'            },
  { id:'gi_welkin', gems:0,    bonus:90,   priceINR:319,  productCode:'WELKIN_MOON', label:'Welkin Moon Blessing' },
  { id:'gi_bp',     gems:0,    bonus:0,    priceINR:799,  productCode:'BATTLE_PASS', label:'Gnostic Hymn Battle Pass' },
];

const sleep  = (ms) => new Promise(r => setTimeout(r, ms));
const fakeNames = {
  mlbb:    ['PhantomX99','NightBlade','StormRider','IceKing','ShadowArcher','BlazeMaster'],
  genshin: ['TravelerX','AetherMC','WindRider','GeoUser','LumineHQ','PaimonFan'],
};
const isSim = (g) => g==='mlbb'
  ? !process.env.MLBB_MERCHANT_ID    || process.env.MLBB_MERCHANT_ID    === 'your_merchant_id'
  : !process.env.GENSHIN_APP_ID      || process.env.GENSHIN_APP_ID      === 'your_app_id';

// ── MLBB ─────────────────────────────────────────────────────
const mlbbBase  = () => process.env.MLBB_ENV==='production' ? (process.env.MLBB_API_BASE||'https://api.mobilelegends.com') : (process.env.MLBB_SANDBOX_BASE||'https://sandbox-api.mobilelegends.com');
const signMlbb  = (p) => { const s = Object.keys(p).sort().map(k=>`${k}=${p[k]}`).join('&'); return crypto.createHmac('sha256', process.env.MLBB_API_SECRET||'sim').update(s).digest('hex'); };

const verifyMlbbPlayer = async (userId, zoneId) => {
  if (isSim('mlbb')) { await sleep(600+Math.random()*500); return { success:true, playerName:fakeNames.mlbb[Math.floor(Math.random()*6)], userId, zoneId, simulated:true }; }
  const ts=Math.floor(Date.now()/1000).toString(), p={merchant_id:process.env.MLBB_MERCHANT_ID,user_id:userId,zone_id:zoneId,timestamp:ts}; p.sign=signMlbb(p);
  const { data } = await axios.post(`${mlbbBase()}/topup/v2/query_role`, p, { headers:{'Content-Type':'application/json','X-Api-Key':process.env.MLBB_API_KEY}, timeout:12000 });
  if (data.code!==0) throw new Error(`MLBB: ${data.message}`);
  return { success:true, playerName:data.data.role_name, userId, zoneId };
};

const deliverMlbb = async ({ userId, zoneId, productCode, txnId }) => {
  if (isSim('mlbb')) { await sleep(900+Math.random()*700); return { success:true, gameOrderId:`MLBB_SIM_${Date.now()}`, simulated:true }; }
  const ts=Math.floor(Date.now()/1000).toString(), p={merchant_id:process.env.MLBB_MERCHANT_ID,user_id:userId,zone_id:zoneId,product_code:productCode,order_id:txnId,timestamp:ts,callback_url:process.env.MLBB_CALLBACK_URL||''}; p.sign=signMlbb(p);
  const { data } = await axios.post(`${mlbbBase()}/topup/v2/create_order`, p, { headers:{'Content-Type':'application/json','X-Api-Key':process.env.MLBB_API_KEY}, timeout:30000 });
  if (data.code!==0) throw new Error(`MLBB delivery failed: ${data.message}`);
  return { success:true, gameOrderId:data.data.game_order_id };
};

// ── Genshin ───────────────────────────────────────────────────
const genshinBase   = () => process.env.GENSHIN_ENV==='production' ? (process.env.GENSHIN_API_BASE||'https://hk4e-sdk.hoyoverse.com') : (process.env.GENSHIN_SANDBOX_BASE||'https://sandbox-hk4e-sdk.hoyoverse.com');
const genshinRegion = (uid) => ({'1':'cn_gf01','2':'cn_gf01','3':'cn_gf01','4':'cn_gf01','5':'cn_qd01','6':'os_usa','7':'os_euro','8':'os_asia','9':'os_cht'}[String(uid)[0]]||'os_asia');
const signGenshin   = (p) => { const s=Object.keys(p).filter(k=>p[k]!==''&&p[k]!=null).sort().map(k=>`${k}=${p[k]}`).join('&')+`&key=${process.env.GENSHIN_SECRET_KEY||'sim'}`; return crypto.createHash('md5').update(s).digest('hex').toLowerCase(); };

const verifyGenshinPlayer = async (uid) => {
  if (isSim('genshin')) { await sleep(600+Math.random()*500); return { success:true, playerName:fakeNames.genshin[Math.floor(Math.random()*6)], uid, region:genshinRegion(uid), simulated:true }; }
  const ts=Math.floor(Date.now()/1000).toString(), p={app_id:process.env.GENSHIN_APP_ID,channel_id:process.env.GENSHIN_CHANNEL_ID,uid,region:genshinRegion(uid),timestamp:ts}; p.sign=signGenshin(p);
  const { data } = await axios.get(`${genshinBase()}/common/hk4e_global/hkrpg/api/account/player/check`, { params:p, headers:{'X-Rpc-App-Id':process.env.GENSHIN_APP_ID}, timeout:12000 });
  if (data.retcode!==0) throw new Error(`Genshin: ${data.message}`);
  return { success:true, playerName:data.data.nickname, uid };
};

const deliverGenshin = async ({ uid, productCode, txnId }) => {
  if (isSim('genshin')) { await sleep(900+Math.random()*700); return { success:true, gameOrderId:`GI_SIM_${Date.now()}`, simulated:true }; }
  const ts=Math.floor(Date.now()/1000).toString(), p={app_id:process.env.GENSHIN_APP_ID,channel_id:process.env.GENSHIN_CHANNEL_ID,uid,region:genshinRegion(uid),product_code:productCode,order_id:txnId,timestamp:ts,notify_url:process.env.GENSHIN_CALLBACK_URL||''}; p.sign=signGenshin(p);
  const { data } = await axios.post(`${genshinBase()}/common/hk4e_global/hkrpg/api/deliver/create`, p, { headers:{'Content-Type':'application/json','X-Rpc-App-Id':process.env.GENSHIN_APP_ID}, timeout:30000 });
  if (data.retcode!==0) throw new Error(`Genshin delivery failed: ${data.message}`);
  return { success:true, gameOrderId:data.data.order_id };
};

const verifyGenshinCallback = (params, receivedSign) => { const {sign:_s,...rest}=params; return signGenshin(rest)===receivedSign; };

// ── Unified ───────────────────────────────────────────────────
const verifyPlayer = (game, playerId, zoneId) => {
  if (game==='mlbb')    return verifyMlbbPlayer(playerId, zoneId);
  if (game==='genshin') return verifyGenshinPlayer(playerId);
  throw new Error('Unknown game: '+game);
};

const deliverDiamonds = async (game, payload, attempt=1) => {
  try {
    if (game==='mlbb')    return await deliverMlbb(payload);
    if (game==='genshin') return await deliverGenshin(payload);
    throw new Error('Unknown game');
  } catch (err) {
    if (attempt<3) { console.warn(`[GAME-API] Attempt ${attempt} failed, retry in ${attempt*2}s`); await sleep(attempt*2000); return deliverDiamonds(game, payload, attempt+1); }
    throw err;
  }
};

module.exports = { MLBB_PACKAGES, GENSHIN_PACKAGES, verifyPlayer, deliverDiamonds, verifyGenshinCallback };
