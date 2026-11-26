#!/usr/bin/env node
/* eslint-env node */
// Starts Expo and auto-picks the real Wi-Fi/Ethernet LAN IP (ignoring VPN / virtual adapters
// such as Radmin, Hamachi, WSL, Docker, VirtualBox) so the QR code works on any machine.
const os = require('os');
const { spawn } = require('child_process');

const args = process.argv.slice(2);
const env = { ...process.env };

const VIRTUAL = /radmin|hamachi|tailscale|zerotier|wsl|vethernet|hyper-v|virtualbox|vbox|vmware|vmnet|docker|br-|utun|tun|tap|loopback/i;
const PHYSICAL = /wi-?fi|wlan|wireless|en0|ethernet|eth0/i;

const isPrivate = (ip) =>
  /^192\.168\./.test(ip) || /^10\./.test(ip) || /^172\.(1[6-9]|2\d|3[01])\./.test(ip);

const pickLanIp = () => {
  let best = null;
  let bestScore = -1;
  for (const [name, list] of Object.entries(os.networkInterfaces())) {
    for (const info of list || []) {
      if (info.family !== 'IPv4' || info.internal || !isPrivate(info.address)) continue;
      if (VIRTUAL.test(name) || info.address.startsWith('192.168.56.')) continue;
      let score = 1;
      if (PHYSICAL.test(name)) score += 2;
      if (info.address.startsWith('192.168.')) score += 1;
      if (score > bestScore) {
        best = info.address;
        bestScore = score;
      }
    }
  }
  return best;
};

const hasHostArg = args.some((a) => ['--tunnel', '--localhost', '-m', '--host'].includes(a));

if (!env.REACT_NATIVE_PACKAGER_HOSTNAME && !hasHostArg) {
  const ip = pickLanIp();
  if (ip) {
    env.REACT_NATIVE_PACKAGER_HOSTNAME = ip;
    console.log(`[ExpenseMate] Dùng IP mạng LAN: ${ip} (điện thoại cần cùng Wi-Fi).`);
    console.log('[ExpenseMate] Khác mạng / bị tường lửa chặn? Dùng: npm run tunnel');
  }
}

const child = spawn(process.execPath, [require.resolve('expo/bin/cli'), 'start', ...args], {
  stdio: 'inherit',
  env,
});
child.on('exit', (code) => process.exit(code ?? 0));
