import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
const N=2**17, r=8, p=1, maxmem=256*1024*1024;
function derive(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve,reject) => {
    scrypt(password,salt,64,{N,r,p,maxmem},(error,key)=>error ? reject(error) : resolve(key));
  });
}
export async function hashPassword(password: string): Promise<string> {
  const salt=randomBytes(16), key=await derive(password,salt);
  return ['scrypt',N,r,p,salt.toString('hex'),key.toString('hex')].join('$');
}
export async function verifyPassword(password: string, encoded: string): Promise<boolean> {
  const parts=encoded.split('$');
  if(parts.length!==6 || parts[0]!=='scrypt' || parts[1]!==String(N) || parts[2]!==String(r) || parts[3]!==String(p)
    || !/^[a-f0-9]{32}$/.test(parts[4]!) || !/^[a-f0-9]{128}$/.test(parts[5]!)) return false;
  const key=await derive(password,Buffer.from(parts[4]!,'hex'));
  return timingSafeEqual(key,Buffer.from(parts[5]!,'hex'));
}
