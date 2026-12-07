import { describe,it,expect } from 'vitest';
import { hashPassword,verifyPassword } from '../../apps/api/src/auth/password.js';
import { configFromEnv } from '../../apps/api/src/config.js';
describe('seguridad local',()=>{
  it('scrypt asíncrono funciona con N=2^17 y sal aleatoria de 16 bytes',async()=>{
    const first=await hashPassword('Credencial ficticia de prueba');
    const second=await hashPassword('Credencial ficticia de prueba');
    expect(first).toMatch(/^scrypt\$131072\$8\$1\$[a-f0-9]{32}\$[a-f0-9]{128}$/);
    expect(first).not.toBe(second);
    expect(await verifyPassword('Credencial ficticia de prueba',first)).toBe(true);
    expect(await verifyPassword('Incorrecta',first)).toBe(false);
  });
  it('rechaza HTTP fuera de localhost y en producción',()=>{
    const saved={...process.env};
    try {
      process.env.DATABASE_URL='postgresql://example.invalid/p12';
      process.env.NODE_ENV='development';
      process.env.DEV_ORIGIN='http://127.0.0.1:5173';
      process.env.APP_ORIGIN='http://example.invalid';
      expect(()=>configFromEnv()).toThrow('HTTP');
      process.env.APP_ORIGIN='http://localhost:3000';
      expect(configFromEnv().secureCookie).toBe(false);
      process.env.NODE_ENV='production';
      expect(()=>configFromEnv()).toThrow('HTTP');
      process.env.APP_ORIGIN='https://inventory.example.invalid';
      expect(configFromEnv().secureCookie).toBe(true);
    } finally {process.env=saved;}
  });
});
