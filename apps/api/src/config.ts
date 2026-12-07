export interface Config {
  databaseUrl: string;
  origins: string[];
  secureCookie: boolean;
  sessionTtlSeconds: number;
}
export function required(name: string): string {
  const value=process.env[name];
  if (!value) throw new Error('Falta configuración: '+name);
  return value;
}
export function configFromEnv(): Config {
  const production=process.env.NODE_ENV==='production';
  const origins=[required('APP_ORIGIN'), ...(production ? [] : [required('DEV_ORIGIN')])];
  for (const origin of origins) {
    const url=new URL(origin);
    if(url.origin!==origin) throw new Error('Origen inválido');
    if(url.protocol!=='https:' && (production || url.protocol!=='http:' || !['localhost','127.0.0.1','[::1]'].includes(url.hostname)))
      throw new Error('HTTP solo permitido en localhost de desarrollo');
  }
  const ttl=Number(process.env.SESSION_TTL_SECONDS ?? '28800');
  if(!Number.isInteger(ttl)||ttl<60||ttl>86400) throw new Error('Duración de sesión inválida');
  return { databaseUrl: required('DATABASE_URL'), origins, secureCookie: production || new URL(origins[0]!).protocol==='https:', sessionTtlSeconds: ttl };
}
