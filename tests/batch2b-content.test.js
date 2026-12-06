/* 第 2 批 B 的单元测试入口（content）：分模块写在 tests/batch2b/ 下，这里按 cm、cg、m3 的顺序依次引入。
 * tests/index.js 只引入本目录下的 *.test.js，子目录里的文件不会被重复运行。
 * 三个分模块文件都必须存在，缺一个就直接报错。 */
"use strict";
var fs = require("node:fs");
var path = require("node:path");
["cm", "cg", "m3"].forEach(function (m) {
  var f = path.join(__dirname, "batch2b", m + "-content.js");
  if (!fs.existsSync(f)) throw new Error("缺少第 2 批 B 的单元测试文件：tests/batch2b/" + m + "-content.js");
  require(f);
});
