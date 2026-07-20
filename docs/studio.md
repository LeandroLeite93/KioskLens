# KioskLens Studio

O Studio é a nova camada desktop TypeScript do projeto. O núcleo foi separado em pacotes independentes para protocolo NEO, comunicação HID, parser EMV, captura mascarada, simulador e relatórios. O código C++ legado permanece disponível em `src/`.

## Instalar e validar

No WSL, a partir da pasta do projeto:

```bash
cd "/mnt/c/Users/D&D Tech/Desktop/KioskLens"
npm install
npm run typecheck
npm test
npm run build:desktop
```

Para abrir a janela Electron no WSL, instale as bibliotecas gráficas do Chromium caso o sistema informe `libnss3.so` ausente:

```bash
sudo apt update
sudo apt install -y libnss3 libgbm1 libgtk-3-0 libasound2
```

O build gera `out/main`, `out/preload` e `out/renderer`. Para abrir durante o desenvolvimento:

```bash
npm run dev
```

Por padrão a interface usa o dispositivo simulado. A captura física só é selecionada explicitamente:

```bash
KIOSKLENS_SOURCE=physical npm run dev
```

O endereço `http://localhost:5173` é apenas o renderer web/demo e não possui acesso ao `node-hid`. Para dados reais e dinâmicos, use a janela Electron aberta pelo comando acima. O navegador não representa nenhuma leitora física.

## Capturar uma Kiosk IV real

Conecte a leitora ao WSL com `usbipd`, confirme `lsusb` e execute somente os comandos de leitura segura:

```bash
npm run capture -- --vid 0ACD --pid 4480 --name complete-session
```

As respostas completas ficam em `captures/private/` (não versionado). Para gerar uma captura pública para o simulador, com serial/KSN e transporte mascarados:

```bash
npm run capture -- --vid 0ACD --pid 4480 --name demo-device --public
```

O transporte público permanece redigido por padrão. Para um fixture de replay, só use `--reviewed-transport` depois de revisar manualmente cada resposta e confirmar que não há PAN, trilha, certificado ou outro dado de produção.

O capturador registra timestamp, TX/RX, duração, quantidade de fragmentos, CRC e status. Ele não executa setters de RTC, injeção/remoção de chaves ou outros comandos mutáveis.

## Benchmark

O benchmark aceita de 50 a 100 execuções do firmware completo e salva o resultado fora do Git:

```bash
npm run benchmark -- --vid 0ACD --pid 4480 --executions 100
```

## Relatórios

Uma captura finalizada pode gerar HTML ou CSV sem incluir os dumps de transporte:

```bash
npm run report -- --input captures/private/complete-session.json --output reports/private/kiosklens-report.html --format html
npm run report -- --input captures/private/complete-session.json --output reports/private/kiosklens-report.csv --format csv
```

## Simulador e cenários de erro

O `packages/device-simulator` reproduz capturas públicas sem hardware. Os cenários disponíveis são `normal`, `slow`, `timeout`, `invalid-crc`, `disconnected`, `unsupported`, `fragmented` e `malformed`.

## Semântica de segurança

`Suporte RKI` indica apenas que o perfil/modelo possui capacidade catalogada. `RKI detectado` e `KSN` só são exibidos como confirmados quando uma resposta válida de DUKPT é recebida (`81-0C/81-0B` ou o caminho legado do Kiosk IV `81-0A/05`). Ausência de chave não é convertida em “SIM”. Dados reais devem permanecer em `captures/private/`, `logs/private/` e `reports/private/`.
