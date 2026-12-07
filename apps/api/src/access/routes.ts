import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import { AppError } from '../errors.js';
import { createUser,updateUser,resetPassword,publicUserSql,type UserProfile } from './service.js';
const params={type:'object',additionalProperties:false,required:['id'],properties:{id:{type:'string',format:'uuid'}}};
const password={type:'string',minLength:16,maxLength:256};
const profileProperties={displayName:{type:'string',minLength:1,maxLength:120,pattern:'\\S'},role:{type:'string',enum:['OPERATIONS','SALES','ADMIN']},active:{type:'boolean'}};
export function accessRoutes(app:FastifyInstance,pool:Pool) {
  function requireAdmin(role:string){if(role!=='ADMIN')throw new AppError(403,'ADMIN_REQUIRED','La gestión de accesos requiere Administración.');}
  const pageSchema={type:'object',additionalProperties:false,properties:{page:{type:'string',pattern:'^[1-9][0-9]{0,5}$'}}};
  app.get<{Querystring:{page?:string}}>('/api/users',{schema:{querystring:pageSchema}},async request=>{
    requireAdmin(request.actor!.role);
    const page=Number(request.query.page??1),pageSize=20;
    const result=await pool.query(publicUserSql+' ORDER BY username LIMIT $1 OFFSET $2',[pageSize+1,(page-1)*pageSize]);
    return {items:result.rows.slice(0,pageSize),page,pageSize,hasNext:result.rows.length>pageSize};
  });
  app.post<{Body:UserProfile&{username:string;password:string}}>('/api/users',{schema:{body:{type:'object',additionalProperties:false,
    required:['username','password','displayName','role','active'],properties:{...profileProperties,username:{type:'string',minLength:3,maxLength:80},password}}}},async(request,reply)=>{
    requireAdmin(request.actor!.role);
    return reply.code(201).send(await createUser(pool,request.actor!.id,request.actor!.tokenHash,request.body));
  });
  app.patch<{Params:{id:string};Body:UserProfile}>('/api/users/:id',{schema:{params,body:{type:'object',additionalProperties:false,required:['displayName','role','active'],properties:profileProperties}}},async request=>{
    requireAdmin(request.actor!.role);
    return updateUser(pool,request.actor!.id,request.actor!.tokenHash,request.params.id,request.body);
  });
  app.post<{Params:{id:string};Body:{password:string}}>('/api/users/:id/password',{schema:{params,body:{type:'object',additionalProperties:false,required:['password'],properties:{password}}}},async request=>{
    requireAdmin(request.actor!.role);
    return resetPassword(pool,request.actor!.id,request.actor!.tokenHash,request.params.id,request.body.password);
  });
  app.get<{Params:{id:string};Querystring:{page?:string}}>('/api/users/:id/audit',{schema:{params,querystring:pageSchema}},async request=>{
    requireAdmin(request.actor!.role);
    if(!(await pool.query('SELECT id FROM p12.users WHERE id=$1',[request.params.id])).rowCount)throw new AppError(404,'USER_NOT_FOUND','El usuario no existe.');
    const page=Number(request.query.page??1),pageSize=20;
    const result=await pool.query('SELECT a.id,a.action,a.created_at AS "createdAt",u.display_name AS actor,a.before_data AS before,a.after_data AS after FROM p12.access_audit a JOIN p12.users u ON u.id=a.actor_id WHERE a.user_id=$1 ORDER BY a.created_at DESC,a.id DESC LIMIT $2 OFFSET $3',[request.params.id,pageSize+1,(page-1)*pageSize]);
    return {items:result.rows.slice(0,pageSize),page,pageSize,hasNext:result.rows.length>pageSize};
  });
}
