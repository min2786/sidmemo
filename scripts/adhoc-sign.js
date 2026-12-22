// 맥: 유료 인증서 없이도 실행되게 임시(ad-hoc) 서명. 안 하면 애플 실리콘에서 '손상된 앱'으로 뜸
const { execFileSync } = require('child_process');
const path = require('path');
exports.default = async ctx => {
  if (ctx.electronPlatformName !== 'darwin' || process.platform !== 'darwin' || ctx.appOutDir.endsWith('-temp')) return; // 합치기 전 중간 결과는 건너뜀
  const app = path.join(ctx.appOutDir, `${ctx.packager.appInfo.productFilename}.app`);
  execFileSync('codesign', ['--force', '--deep', '--sign', '-', app], { stdio: 'inherit' });
};
