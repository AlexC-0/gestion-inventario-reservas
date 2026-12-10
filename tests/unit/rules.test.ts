import { describe,it,expect } from 'vitest';
import { nextPhysical,normalizeSku,movementFingerprint } from '../../apps/api/src/inventory/rules.js';
import { AppError } from '../../apps/api/src/errors.js';
describe('reglas de inventario',()=>{
  it('normaliza SKU y rechaza entradas vacías o ilegibles',()=>{
    expect(normalizeSku(' alm-caja ')).toBe('ALM-CAJA');
    expect(()=>normalizeSku('  ')).toThrow(AppError);
  });
  it('respeta reservado al calcular la salida, incluso antes de implementar reservas',()=>{
    expect(nextPhysical(10,3,'OUT',7)).toBe(3);
    expect(()=>nextPhysical(10,3,'OUT',8)).toThrow('disponibles');
    expect(nextPhysical(10,3,'IN',2)).toBe(12);
  });
  it.each([0,-1,1.5,NaN,Infinity,1000001])('rechaza cantidad %s',quantity=>{
    expect(()=>nextPhysical(10,0,'IN',quantity)).toThrow(AppError);
  });
  it('conserva fronteras inclusivas de operación y saldo',()=>{
    expect(nextPhysical(999000000,0,'IN',1000000)).toBe(1000000000);
    expect(()=>nextPhysical(999000001,0,'IN',1000000)).toThrow('máximo');
    expect(nextPhysical(1,0,'OUT',1)).toBe(0);
  });
  it('la huella conserva recurso, tipo, cantidad y motivo en orden estable',()=>{
    const body={type:'IN' as const,quantity:10,reason:'Prueba'};
    const hash=movementFingerprint('abc',body);
    expect(hash).toBe(movementFingerprint('abc',{reason:'Prueba',quantity:10,type:'IN'}));
    expect(hash).not.toBe(movementFingerprint('abc',{...body,quantity:11}));
    expect(hash).not.toBe(movementFingerprint('def',body));
  });
});
