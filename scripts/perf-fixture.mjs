import bcrypt from 'bcryptjs';

// Ten times the December reference catalog, including repeated swatches across products.
export async function seed(client, password) {
  await client.query(`
CREATE SCHEMA extensions;
CREATE EXTENSION pgcrypto WITH SCHEMA extensions;
insert into "Category" (id,slug,"nameEn","nameAr","updatedAt") select 'cat'||i,'cat'||i,'Category '||i,'Category '||i,now() from generate_series(0,5)i;
insert into "Product" (id,slug,"nameEn","nameAr","descriptionEn","descriptionAr","basePrice","discountPrice","categoryId","isNewArrival","isBestSeller","createdAt","updatedAt") select 'p'||lpad(i::text,24,'0'),'bag-'||i,'Bag '||i,'Bag '||i,repeat('Handbag ',14),repeat('Bag ',18),350,case when i<=360 then 300 end,'cat'||(i%6),i<=12,i<=8,timestamp '2025-01-01'-interval '1 minute'*i,timestamp '2025-01-01'-interval '1 minute'*i from generate_series(1,1160)i;
insert into "ProductColorVariant" (id,"productId","colorNameEn","colorNameAr","colorHex",sku,stock,"displayOrder","updatedAt") select 'v'||lpad(i::text,24,'0'),'p'||lpad(((i-1)%1160+1)::text,24,'0'),'Shade '||(i%17),'Shade '||(i%17),'#'||lpad(to_hex(i%17),6,'0'),'BENCH-'||i,case when i%9=0 then 2 else 14 end,i,now() from generate_series(1,4100)i;
insert into "ProductImage" (id,"productId",url,"isMain","displayOrder") select 'i'||lpad(i::text,24,'0'),'p'||lpad(((i-1)%1160+1)::text,24,'0'),'/brand/campaign-see-yourself.jpeg?'||repeat('x',64)||i,i<=1160,i from generate_series(1,5290)i;
insert into "ShippingGovernorate" (id,code,"nameEn","nameAr","shippingFee","updatedAt") select 'g'||i,'bench'||i,'Area '||i,'Area '||i,50,now() from generate_series(1,27)i;
insert into "SiteSetting" (id,key,value,"updatedAt") values ('set1','wallet_name','Test Store',now()),('set2','concierge_phone','01234567890',now());
`)
  await client.query('insert into "AdminUser" (id,email,name,"passwordHash","updatedAt") values ($1,$2,$3,$4,now())',['bench','bench@example.test','Fixture',await bcrypt.hash(password,10)])
  await client.query('ANALYZE "Product", "ProductColorVariant", "ProductImage"');
}
