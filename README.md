# KioskLens

> A implementação nova do KioskLens Studio está documentada em [docs/studio.md](docs/studio.md).

Validação física atualmente realizada no **Kiosk IV (VID 0ACD, PID 4480)**. Os transports e parsers permanecem genéricos para outras leitoras ID TECH, mas seus resultados devem ser considerados não validados em hardware até serem conferidos com o respectivo modelo.

Diagnóstico somente-leitura para leitoras ID TECH NEO e Kiosk via USB HID ou serial.

O projeto usa o enquadramento Protocol 2 documentado no NEO 2 IDG: cabeçalho `ViVOtech2\0`, CRC-16/CCITT, respostas com CRC em ordem MSB/LSB e relatórios HID de 64 bytes (ID + 63 bytes). Frames HID maiores são fragmentados nos report IDs 2/3/4. Para Kiosk IV antigos, o executável tenta automaticamente os transports HID legados como fallback.

## O que é coletado

- identificação USB (VID/PID, fabricante, produto, usage page/usage e interface);
- família e geração NEO pelo catálogo do SDK Universal (`NEO2_Devices.xml`), incluindo Kiosk IV, Kiosk V, VP3350/3600/5200/5300/6100/6300/6800/6810/6820/6825/7200/8810, AP3880P/AP6800 e bootloader;
- ping e versão completa (`18-01`, `29-00`), versão principal/TLV `DF62` (`09-03`), serial (`12-01`);
- módulos (`09-20`), informações de produto contactless (`29-01`), slots de chave (`81-0C`), KSN/estado por slot (`81-0B`), certificados (`81-0E`) e estado NEO 3 (`32-03`);
- compatibilidade legada Kiosk IV: KSN via `81-0A` com parÃ¢metro `05` quando `81-0C` nÃ£o lista slots;
- nome Bluetooth do Kiosk V (`77-82`) quando o perfil declara esse recurso;
- classificação opcional do ambiente por prefixo KSN, configurável em `KSN_RULES`.

Nenhum comando de gravação, injeção de chave, reboot, limpeza, alteração de configuração ou transação é enviado. Respostas com status de comando não suportado são ignoradas para permitir que o mesmo binário seja usado em modelos diferentes.

## RKI no resumo

O resumo principal separa `Suporte RKI` de `RKI`: o primeiro indica capacidade da famÃ­lia NEO; o segundo sÃ³ Ã© `SIM` quando uma chave DUKPT vÃ¡lida Ã© confirmada pelo leitor. Sem chave, a saÃ­da Ã© `RKI: NAO (nenhuma chave DUKPT detectada)`. Nenhum material criptogrÃ¡fico Ã© exibido ou injetado.

## KioskLens Studio

O Studio Ã© a interface Electron/React para diagnÃ³stico fÃ­sico. O navegador nÃ£o possui acesso ao `node-hid` e exibe apenas o modo sem HID; use a janela Electron para dados reais e dinÃ¢micos.

```bash
cd "/mnt/c/Users/D&D Tech/Desktop/KioskLens"
npm install
npm run typecheck
npm test
KIOSKLENS_SOURCE=physical npm run dev
```

O terminal deve informar `http://localhost:5173` sem trocar para outra porta. Se houver uma instÃ¢ncia antiga, encerre-a antes de iniciar:

```bash
wsl pkill -f electron
wsl pkill -f electron-vite
```

Para validar a mesma leitora diretamente pelo nÃºcleo:

```bash
npm run inspect -- --vid 0ACD --pid 4480
```

No Kiosk IV, `81-0C` pode retornar erro mesmo quando existe RKI. Esse modelo utiliza o caminho legado `81-0A` com payload `05`; o KioskLens Studio marca `81-0C` como ignorado quando nÃ£o suportado e confirma RKI somente quando o KSN legado Ã© retornado. CRC vÃ¡lido nÃ£o significa que exista uma chave.

## Build

Requisitos: CMake 3.15+, compilador C++17, `pkg-config` e `hidapi-libusb`.

```bash
sudo apt update
sudo apt install -y build-essential cmake pkg-config libhidapi-dev
cmake -S . -B build
cmake --build build -j$(nproc)
ctest --test-dir build --output-on-failure
```

Executáveis:

```text
build/src/probe_hid/kiosk-lens
build/src/probe_serial/kiosk-lens-serial
```

## Uso HID

```bash
# detecta todas as interfaces ID TECH conhecidas
sudo ./build/src/probe_hid/kiosk-lens

# lista sem sondar
./build/src/probe_hid/kiosk-lens --list

# mostra o catálogo de VID/PID importado do SDK
./build/src/probe_hid/kiosk-lens --profiles

# restringe a uma leitora (hexadecimal, com ou sem 0x)
sudo ./build/src/probe_hid/kiosk-lens 0ACD 4480

# somente informações principais: firmware, serial, RKI, chaves e KSN/ambiente
sudo ./build/src/probe_hid/kiosk-lens --summary 0ACD 4480

# todas as informações: módulos, produto, certificados, Bluetooth e detalhes
sudo ./build/src/probe_hid/kiosk-lens --full 0ACD 4480
```

Sem `--summary` ou `--full`, o modo padrão é o resumo. O modo `--full` mantém a saída detalhada para investigação.

No Kiosk V USB-C, anexe o dispositivo ao WSL com `usbipd`, confira `lsusb` e execute o binário com permissão para a interface HID. Em Linux nativo, configure udev em vez de usar `sudo` continuamente.

## Uso serial

```bash
sudo ./build/src/probe_serial/kiosk-lens-serial /dev/ttyUSB0
```

O perfil serial documentado usa 115200 8N1. A mesma validação de comprimento, cabeçalho e CRC usada no HID é aplicada antes de interpretar qualquer resposta.

## Regras de ambiente por KSN

As regras padrão cobrem os prefixos observados no ambiente KioskLens. Para substituir ou acrescentar rótulos, use `prefixo:rotulo` separado por `;`:

```bash
export KSN_RULES='FFFFF16001:Cielo Connecta - Producao;FFFFF99995:Cielo Connecta - Homologacao'
sudo -E ./build/src/probe_hid/kiosk-lens 0ACD 4480
```

O KSN e os dados de chave são apenas identificadores retornados pelo leitor; o utilitário nunca exibe material criptográfico.

## Estrutura

- `src/idtech/idtech_frame.*`: construção e validação de Protocol 2, CRC, status e ASCII;
- `src/idtech/idtech_tlv.*`: parsers de firmware, slots/KSN, certificados, VID/PID, estado e blocos de módulos;
- `src/idtech/idtech_devices.*`: catálogo de dispositivos do SDK;
- `src/probe_hid`: enumerador e transport HID Protocol 2/legado;
- `src/probe_serial`: transport serial validado;
- `tests`: frames publicados no IDG, CRC, parsers e rejeição de CRC inválido.

As associações KSN → ambiente são específicas do adquirente e não são definidas pela ID TECH; trate os rótulos como configuração operacional local.
