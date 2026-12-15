const assert=require("node:assert/strict");
const {sourceUrl,cloudCandidate}=require("./migrate-cloudinary-to-r2");
assert.equal(sourceUrl("https://res.cloudinary.com/demo/image/upload/v123/pic.jpg","image","demo"),"https://res.cloudinary.com/demo/image/upload/v123/pic.jpg");
assert.equal(sourceUrl("https://player.cloudinary.com/embed/?cloud_name=demo&public_id=folder%2Fclip","video","demo"),"https://res.cloudinary.com/demo/video/upload/vc_h264,ac_aac/folder/clip.mp4");
assert.equal(sourceUrl("https://media.mvrprompts.com/images/pic.jpg","image","demo"),null);
assert.equal(cloudCandidate("https://evil.example/?url=res.cloudinary.com"),false);
assert.throws(()=>sourceUrl("https://res.cloudinary.com/other/image/upload/pic.jpg","image","demo"));
assert.throws(()=>sourceUrl("https://res.cloudinary.com/demo/image/authenticated/pic.jpg","image","demo"));
assert.throws(()=>sourceUrl("https://player.cloudinary.com/embed/?cloud_name=demo&public_id=..%2Fsecret","video","demo"));
console.log("Migration URL tests passed");

const {objectKey,signTicket}=require("./migrate-cloudinary-to-r2");
const crypto=require("node:crypto");
const key=objectKey("image","image/jpeg","a".repeat(64));
assert.match(key,/^images\/[0-9]{13}-[a-f0-9-]{36}\.jpg$/);
const secret="b".repeat(64),expires=1800000000,size=100;
assert.equal(signTicket(key,"image/jpeg",size,secret,expires),expires+"."+size+"."+crypto.createHmac("sha256",secret).update(JSON.stringify([key,"image/jpeg",size,expires])).digest("hex"));
console.log("Worker ticket and object key tests passed");
