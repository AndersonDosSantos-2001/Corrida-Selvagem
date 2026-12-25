# Corrida Selvagem — Contexto e Arquitetura do Projeto

## 1. Conceito
**Corrida Selvagem** é um jogo de corrida arcade 3D multiplayer para navegador inspirado em *Crash Nitro Kart*, estrelado por animais da floresta. O jogo suporta até **8 jogadores na mesma rede local (Wi-Fi/LAN)** sem necessidade de hospedagem na nuvem: o PC do Host executa o servidor LAN local e exibe um **QR Code** que os demais jogadores escaneiam no celular ou PC para jogar diretamente na tela do próprio dispositivo.

---

## 2. Stack Definida
- **Frontend UI / Lobby / HUD:** React + Vite + Tailwind CSS v4 (`lucide-react`, `qrcode.react`, `socket.io-client`).
- **Motor 3D:** Three.js puro (`three`), totalmente desacoplado do ciclo de renderização do React (loop `requestAnimationFrame` próprio a 60 FPS com Zero-Allocation por frame, materiais leves Lambert/Phong, `ACESFilmicToneMapping`, geometrias mescladas e pools `InstancedMesh` mantendo o jogo abaixo de ~25–30 Draw Calls mesmo com itens/caixas ativos, Blob Shadow e visuais de combate compartilhados, HUD via DOM refs sem `backdrop-blur`, Speed Fog radial sem blur, Modo Nitidez Máxima com filtragem anisotrópica e Qualidade Adaptativa).
- **Backend LAN:** Node.js (ES Modules) + Express + Socket.io (estado em memória com barreira de carregamento sincronizada `loading → countdown → racing`, compensação de relógio por RTT `time_sync`, tick fixo de broadcast a 20 Hz, sincronia determinística de caixas/mecanismos/armadilhas/projéteis e interpolação exponencial a 60 FPS no cliente).

---

## 3. Mecânicas Principais (Inspiradas em *Crash Nitro Kart*)
- Câmera em 3ª pessoa dinâmica (`FOV` progressivo + micro-tremor no nitro), Speed Fog radial nas bordas, física arcade suave e controles híbridos automáticos (Teclado/Gamepad no PC + controles Touch separados em modo paisagem no celular).
- **Power Slide Lateral Autêntico (Fases 4 e 5.5):** `DRIFT` dedicado (`Ctrl`/`C` no PC, `L1`/`R1` no Gamepad, botão roxo `DRIFT` no mobile) **sem salto vertical**, engate imediato acima de `speed > 9`, vetor real de deslizamento lateral externo (`22%–32%`), arco controlável por contra-esterço, medidor 3x e reserva até **Fogo Azul** (`1.34x`). `PULAR` (`Espaço` no PC, `A` no Gamepad, botão amarelo `PULAR` no mobile) exclusivo para saltos, rampas, barreiras móveis e sacudir Caixa TNT.
- **Sistema de Caixas, Frutas e Itens (Fase 5):** 4 tipos de caixas instanciadas com respawn sincronizado (6s), acúmulo de até 10 frutas (+6% velocidade base + modo **TURBINADO!** que fortalece todos os 6 itens), 2 mecanismos temporários na pista (8s) e combate sincronizado em LAN.

---

## Estado Atual do Projeto (Fases 1, 2, 2.5, 2.6, 3, 4, 5 e 5.5 Concluídas)

### Refinamentos da Fase 5.5 (Física, Drift Lateral, Speed Fog e Sincronia de Largada)
1. **Hierarquia `kartRigGroup` (`KartMesh.js`):**
   - `this.kartRigGroup` dentro de `this.group` agrupa `this.chassisGroup` + `frontWheelPivots` + `rearAxleMesh` (apenas `blobShadowMesh`, `shieldMesh` e `maskAuraMesh` ficam fora).
   - `driftVisualAngle + spinVisualAngle` giram `this.kartRigGroup.rotation.y`, fazendo o veículo inteiro (chassi, piloto e 4 rodas) girar junto na lama/ataques e ficar atravessado lateralmente no drift com leve contra-esterço realista nas rodas dianteiras; `bodyRoll` e `pitch` continuam no `chassisGroup` para o balanço da suspensão.
2. **Drift Dedicado Sem Pular + Curva de Velocidade Suavizada (`InputManager.js`, `KartPhysics.js`):**
   - `Ctrl`, `C`, `L1`/`R1` (Gamepad) e botão mobile `DRIFT` nunca aplicam `HOP_VELOCITY` — apenas leve compressão tátil na suspensão (`driftSquatTimer`), mantendo as rodas coladas no asfalto e engatando imediatamente quando `driftHold && grounded && speed > 9 && |steer| > 0.1`.
   - `HOP_VELOCITY` exclusivo para `Espaço` (PC), botão `A` (Gamepad) e botão `PULAR` (mobile).
   - Nova curva de velocidade (~22–25% mais suave e legível): `baseMaxSpeed = 25.5 + (statSpeed - 1) * 0.85`, `acceleration = 19 + (statAccel - 1) * 1.35`, `turnRate = 1.65 + (statTurn - 1) * 0.065`, turbos `[1.0, 1.18, 1.26, 1.34]`, `SPEED_TO_KMH = 4.0`, rampa recalibrada (`19.8 + speed * 0.15`).
3. **Power Slide com Deslizamento Lateral Real (`KartPhysics.js`):**
   - Arco guiado por `steerAlign = input.steer * driftDir`: esterço para dentro (`1.05x`), neutro (`0.62x`), contra-esterço (`0.16x`).
   - Vetor real de deslizamento externo (`right * driftDir * lateralSlipRatio`, `22%–32%` da velocidade) combinado ao ângulo atravessado do kart (`0.36–0.48 rad`).
   - Raspão na zebra não cancela o drift; apenas soltar `DRIFT`, frear, cair abaixo de `speed < 8` ou sofrer spin-out encerra o drift.
4. **Speed Fog Radial + Linhas de Vento + Câmera Dinâmica (`RaceScreen.jsx`, `CameraController.js`, `index.css`):**
   - Overlay `pointer-events-none fixed inset-0 z-10` 100% via DOM `useRef` e **zero `backdrop-blur`**: halo radial nas bordas (centro 52% 100% nítido) em dourado (Lv1), laranja (Lv2/Máscara) e azul elétrico (Lv3 Fogo Azul) + 18 linhas sutis de vento em SVG nas extremidades.
   - `CameraController.js`: `FOV` progressivo (`63° → 71° → 75° → 80°`), recuo suave e micro-tremor de `0.25s` ao estourar cada turbo.
5. **Barreira de Carregamento e Sincronia RTT (`roomManager.js`, `server/index.js`, `socket.js`, `App.jsx`, `RaceEngine.js`, `RaceScreen.jsx`):**
   - Ao iniciar/reiniciar corrida, servidor cria sessão em `phase = 'loading'` (`startTime = null`) com timeout de segurança de **15s** (`LOADING_TIMEOUT_MS`).
   - Cada cliente constrói a pista 3D, executa **2 frames de warm-up WebGL** no `RaceEngine`, mede RTT via `time_sync` (`clockOffset = serverNow - (clientSentAt + rtt / 2)`) e emite `race_client_ready`.
   - O servidor transmite `race_loading_progress` (overlay `"CARREGANDO PISTA... Aguardando pilotos (X/Y)"` com checks verdes) e, somente quando todos os conectados confirmam prontidão (ou um pendente desconecta), emite `race_countdown_start` (`startTime = Date.now() + 3600`), disparando `3 → 2 → 1 → JÁ!` no mesmo décimo de segundo em PC e celular.

### Modo Nitidez Máxima — "Desativar Efeito Blur" (`cs_disable_blur`, padrão `true`)
- Toggle em `SettingsModal.jsx` aplicando `.no-blur-mode` global (`backdrop-filter: none !important`), desativando rebaixamento do DRS em `QualityManager.js`, elevando filtragem anisotrópica nas texturas da pista e removendo `scene.fog`.

### Sistema de Caixas, Frutas e Itens (`CrateManager.js`, `ItemSystem.js`, `itemConfig.js`)
- **26 caixas (IDs `0..25`) em 4 `InstancedMesh`es + pool de estilhaços** com respawn em 6s: 16 Caixas `?` (roleta `0.9s` balanceada por posição), 6 Caixas de Frutas (`+2` até `10/10` = `+6%` velocidade base + modo **`TURBINADO!`**; dano perde 3 frutas), 2 Caixas `x3` (3 cargas ou `+4` frutas) e 2 Caixas `!` (ativam por 8s **Super-Turbo ciano** ou **3 Barreiras Móveis** puláveis com `Espaço`/`PULAR`).
- **6 Itens (Normal / Turbinado com 10 frutas):** Poção de Lama (`mud`), Caixa TNT / NITRO (`tnt` — 3 saltos com `PULAR` soltam a TNT!), Coco Teleguiado (`coconut`), Turbo Selvagem (`turbo` — Fogo Azul turbinado), Escudo Totem (`shield` — 8s/14s) e Máscara da Selva (`mask` — 7s/10s, +25% vel., invulnerável).

### Eventos Socket.io Existentes (Fases 1 a 5.5)
- **Servidor -> Cliente:** `network_info`, `lobby_state`, `race_started`, `race_loading_progress`, `race_countdown_start`, `race_snapshot` (20 Hz com `da`, `ds`, `bst`, `shd`, `msk`, `spn`, `tnt`), `racer_left`, `race_finished`, `crate_broken`, `crate_respawn`, `track_mechanism`, `hazard_spawned`, `hazard_removed`, `projectile_spawned`, `projectile_removed`, `player_attacked`, `lobby_error`.
- **Cliente -> Servidor:** `time_sync` (ack RTT), `join_lobby`, `update_player`, `select_track`, `start_race`, `restart_race`, `race_client_ready`, `player_state` (20 Hz com `da`, `ds`, `bst`, `shd`, `msk`, `spn`, `tnt`), `crate_hit`, `item_drop_hazard`, `hazard_hit`, `item_fire_projectile`, `projectile_hit`, `return_to_lobby`, `disconnect`.
- **HTTP Auxiliar:** `GET /health`.

### Árvore de Arquivos Atual
```text
Corrida Selvagem/
├── CONTEXTO.md
├── server/
│   ├── package.json
│   ├── index.js
│   ├── roomManager.js
│   └── utils/
│       └── network.js
└── client/
    ├── index.html
    ├── package.json
    ├── vite.config.js
    └── src/
        ├── main.jsx
        ├── index.css
        ├── App.jsx
        ├── components/
        │   ├── ConnectionAlerts.jsx
        │   ├── Header.jsx
        │   ├── LobbyScreen.jsx
        │   ├── PilotCustomizer.jsx
        │   ├── PlayerGrid.jsx
        │   ├── PodiumOverlay.jsx
        │   ├── QrCodeCard.jsx
        │   ├── RaceScreen.jsx
        │   ├── SettingsModal.jsx
        │   └── TrackSelector.jsx
        ├── data/
        │   └── gameConfig.js
        ├── game/
        │   ├── CameraController.js
        │   ├── CrateManager.js
        │   ├── InputManager.js
        │   ├── ItemSystem.js
        │   ├── KartMesh.js
        │   ├── KartPhysics.js
        │   ├── QualityManager.js
        │   ├── RaceEngine.js
        │   ├── RemoteKart.js
        │   ├── TrackBuilder.js
        │   ├── geometryUtils.js
        │   └── itemConfig.js
        └── services/
            └── socket.js
```

---

## Roadmap por Fases
- **Fase 1 (Concluída):** Setup, servidor LAN, detecção de IP local, QR Code e Lobby até 8 jogadores.
- **Fase 2 / 2.5 / 2.6 (Concluídas):** Motor 3D Three.js, pista estilizada, física arcade, câmera 3ª pessoa, controles PC/Gamepad/Touch e otimização mobile (~14–18 DC, zero `backdrop-blur`, DOM refs, altura física alvo e `frameMs`).
- **Fase 3 (Concluída):** Multiplayer 3D sincronizado na pista para até 8 karts (20 Hz + interpolação 60 FPS), grid 2×4, contagem regressiva sincronizada, colisão suave, ranking em tempo real e pódio.
- **Fase 4 (Concluída):** Modo Nitidez Máxima (`Desativar Efeito Blur`) + Sistema completo de Power Slide (medidor 3x + reserva até Fogo Azul) sincronizado no multiplayer.
- **Fase 5 (Concluída):** Controles dedicados + 4 tipos de caixas instanciadas, 2 mecanismos de pista, frutas 0–10 (`TURBINADO!`), 6 itens com versão normal/turbinada e sincronia LAN completa.
- **Fase 5.5 (Concluída):** Hierarquia `kartRigGroup` (rodas giram juntas), Drift sem pular com deslizamento lateral real, velocidade suavizada (~22–25%), Speed Fog + linhas de vento sem blur, câmera com micro-tremor e barreira de carregamento sincronizada com `time_sync` RTT.
- **Fase 6 (Próxima):** Modelos 3D estilizados (`.glb` leves), partículas, áudio/trilha e polimento visual.
