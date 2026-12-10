import pg from 'pg';
let pool;
export function database(){
 if(pool)return pool;
 const url=new URL(process.env.DATABASE_URL);
 if(url.protocol!=='postgresql:'||decodeURIComponent(url.username)!=='pakkom_v25_runtime'||!url.hostname.endsWith('.neon.tech')||!url.hostname.includes('-pooler'))throw new Error('Invalid runtime configuration');
 for(const key of ['sslmode','sslcert','sslkey','sslrootcert','uselibpqcompat'])url.searchParams.delete(key);
 pool=new pg.Pool({connectionString:url.toString(),ssl:{rejectUnauthorized:true},max:2,connectionTimeoutMillis:5000,idleTimeoutMillis:10000});
 return pool;
}
