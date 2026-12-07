"use strict";
/* رمز الختمة يبقى أربعة محارف، وهو في رابطها. ولا رمز للمشرف بعد الختمات بالحساب: المشرف
   مالك الختمة يعرفه الخادم من جلسته، فلا يُطلب رمز ولا يُرسل. */
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const read=p=>fs.readFileSync(path.join(__dirname,"..",p),"utf8");

test("the khatmah code is four characters and no organizer code is asked for or sent",()=>{
  assert.match(read("src/home/ui-bindings.mjs"),/c\.length!==4/);
  for(const f of ["src/home/organizer.mjs","src/home/ui-bindings.mjs","src/home/dialogs.mjs","src/home/actions.mjs"]){
    assert.doesNotMatch(read(f),/orgCode|p_org_code|organizerCode/,f);
  }
});
