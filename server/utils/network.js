import os from 'os';

const VIRTUAL_INTERFACE_PATTERN =
  /(wsl|docker|vmware|vmnet|virtualbox|vbox|vethernet|hyper-v|default switch|loopback|tailscale|zerotier|hamachi|wireguard|nordlynx|tun\d*|tap\d*|veth|br-|bridge|virtual|npcap)/i;

// Prefixos MAC (OUI) conhecidos de adaptadores virtuais (VirtualBox, VMware, Hyper-V, Docker, QEMU, Parallels)
const VIRTUAL_MAC_PREFIXES = [
  '0a:00:27', // VirtualBox Host-Only
  '08:00:27', // VirtualBox
  '00:05:69', // VMware
  '00:0c:29', // VMware
  '00:1c:14', // VMware
  '00:50:56', // VMware
  '00:15:5d', // Hyper-V / WSL
  '02:42:', // Docker
  '52:54:00', // QEMU / KVM
  '00:1c:42', // Parallels
  '00:16:3e', // Xen
];

function isVirtualAdapter(interfaceName, mac = '') {
  if (VIRTUAL_INTERFACE_PATTERN.test(interfaceName)) return true;
  const normalizedMac = String(mac).toLowerCase();
  return VIRTUAL_MAC_PREFIXES.some((prefix) => normalizedMac.startsWith(prefix));
}

/**
 * Detecta endereços IPv4 não-internos da máquina local, filtrando/rebaixando
 * interfaces virtuais (WSL, Docker, VMware, VirtualBox, vEthernet, OUIs virtuais)
 * e priorizando IPs de rede local (192.168.x.x, seguido por 10.x.x.x e 172.16-31.x.x).
 */
export function getLocalIPs() {
  const networkInterfaces = os.networkInterfaces();
  const candidates = [];

  for (const [interfaceName, entries] of Object.entries(networkInterfaces)) {
    if (!Array.isArray(entries)) continue;

    for (const entry of entries) {
      const isIPv4 = entry.family === 'IPv4' || entry.family === 4;
      if (!isIPv4 || entry.internal) continue;

      const address = entry.address;
      if (!address || address.startsWith('169.254.')) continue;

      const isVirtual = isVirtualAdapter(interfaceName, entry.mac);
      const is192 = address.startsWith('192.168.');
      const is10 = address.startsWith('10.');
      const is172Private = /^172\.(1[6-9]|2\d|3[0-1])\./.test(address);
      const isLikelyGatewayHost = address.endsWith('.1');
      const isWifi = /(wi-?fi|wlan|wireless)/i.test(interfaceName);
      const isEthernet = /(ethernet|eth\d|lan)/i.test(interfaceName);

      let priority = 50;
      if (!isVirtual) {
        if (is192) {
          priority = isWifi ? 1 : isEthernet ? 2 : 3;
        } else if (is10 || is172Private) {
          priority = isWifi ? 4 : isEthernet ? 5 : 6;
        } else {
          priority = 10;
        }
        // Adaptadores que terminam em .1 (ex: Hotspot ou pontes locais) ficam abaixo de IPs DHCP normais
        if (isLikelyGatewayHost) {
          priority += 10;
        }
      } else {
        if (is192) {
          priority = 30;
        } else if (is10 || is172Private) {
          priority = 35;
        } else {
          priority = 40;
        }
      }

      candidates.push({
        address,
        name: interfaceName,
        isVirtual,
        priority,
      });
    }
  }

  // Remove endereços duplicados mantendo a melhor prioridade
  const uniqueByIp = new Map();
  for (const item of candidates) {
    const existing = uniqueByIp.get(item.address);
    if (!existing || item.priority < existing.priority) {
      uniqueByIp.set(item.address, item);
    }
  }

  const sorted = Array.from(uniqueByIp.values()).sort((a, b) => {
    if (a.priority !== b.priority) return a.priority - b.priority;
    return a.address.localeCompare(b.address);
  });

  // Se houver interfaces físicas válidas, oculta as virtuais (mantendo-as apenas como fallback)
  const physicalOnly = sorted.filter((item) => !item.isVirtual);
  const selected = physicalOnly.length > 0 ? physicalOnly : sorted;

  return selected.map(({ address, name, isVirtual }) => ({
    address,
    name,
    isVirtual,
  }));
}

export function buildNetworkInfo({ serverPort = 3001, clientPort = 5173 } = {}) {
  const interfaces = getLocalIPs();
  const ips = interfaces.map((item) => item.address);
  return {
    ips,
    interfaces,
    primaryIp: ips[0] ?? 'localhost',
    serverPort,
    clientPort,
  };
}
