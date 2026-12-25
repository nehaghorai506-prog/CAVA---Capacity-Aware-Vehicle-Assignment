import pg from "pg";
import { readFileSync } from "node:fs";
const url = /^DATABASE_URL=(.*)$/m.exec(readFileSync(".env.hosted", "utf8"))[1].trim();
const c = new pg.Client({ connectionString: url, ssl: { rejectUnauthorized: false } });
await c.connect();
console.table((await c.query("select order_code, weight_kg, status, address_text from orders order by order_code")).rows);
console.table((await c.query("select v.name, v.registration_no, v.capacity_kg, v.status, p.email driver, p.auth0_sub is not null linked from vehicles v left join profiles p on p.id = v.driver_user_id order by v.name")).rows);
console.log(JSON.stringify((await c.query("select (select count(*) from plans)::int plans, (select count(*) from incidents)::int incidents, (select count(*) from profiles where auth0_sub is not null)::int linked")).rows[0]));
await c.end();
