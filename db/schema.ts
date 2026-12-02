import {sqliteTable,text,integer,index} from 'drizzle-orm/sqlite-core';
export const accountRecords=sqliteTable('account_records',{
 key:text('key').primaryKey(),
 value:text('value').notNull(),
 expiresAt:integer('expires_at'),
},table=>[index('account_records_expiry').on(table.expiresAt)]);
