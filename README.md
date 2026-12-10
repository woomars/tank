# 전차 조준경

폰을 전차 조준경으로 쓰는 팀 전차전입니다. 몸을 돌리면 포탑이 돌고, 폰을 기울이면 포신이 오르내립니다. 북 팀 대 남 팀 최대 3:3으로, 방 번호나 QR로 친구 폰을 모으고 빈 자리는 봇이 채웁니다. 혼자 봇과 할 수도 있습니다. 가로로 든 폰으로 하고, 아이폰은 홈 화면에 추가한 앱으로 엽니다. 지금 개발 중입니다.

**플레이:** https://woomars.github.io/tank/

**조작**
- 포탑: 몸(폰)을 좌우로 돌리기. 포신: 폰을 위아래로 기울이기. 「정밀」을 누르는 동안 천천히 움직이고, 「재정렬」로 기준을 다시 잡습니다. 배율은 시작 화면의 「설정」에서 연습장을 보며 맞춥니다.
- 주행: 화면 왼쪽 반은 왼쪽 캐터필러, 오른쪽 반은 오른쪽 캐터필러. 누르면 전진, 위로 밀면 빨라지고 아래로 밀면 느려지다 후진합니다.
- 「발사」로 쏘고(재장전 5초), 「조준경」으로 확대해 거리 눈금으로 직접 보정합니다. 자동 조준은 없습니다. 「정찰병」은 숨은 적을 잠깐 찾아 팀에 보여 줍니다.

설정과 언어는 쓰고 있는 브라우저에만 남습니다. 대전은 게임 서버 없이 폰끼리 직접(WebRTC) 연결합니다(처음 연결만 PeerJS 공개 중개 서버를 거칩니다).

개인 재미를 위한 비상업 프로젝트입니다. 3D 그리기는 [Three.js](https://threejs.org/), 폰끼리 연결은 [PeerJS](https://peerjs.com/), QR 코드는 [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator)(Kazuhiko Arase)를 썼고, 모두 MIT 라이선스입니다(PeerJS 안에 묶인 webrtc-adapter는 BSD-3-Clause). 버전과 저작권 표시는 [vendor/LICENSES.md](vendor/LICENSES.md)에 있습니다. 소리는 파일 없이 Web Audio로 직접 합성했고, 전차·지형·화면은 코드로 그렸습니다. 코드와 직접 만든 그림은 MIT 라이선스([LICENSE](LICENSE))이고, 외부 라이브러리는 각자의 라이선스를 따릅니다.

## English

**Tank Gunsight** — a team tank battle with your phone as the gunsight. Turn your body to traverse the turret, tilt the phone to raise or lower the gun. North vs. South, up to 3 on 3: gather friends' phones by room number or QR, and bots fill the empty seats. You can also play solo against bots. Hold the phone in landscape; on iPhone, open it from the home screen. In development.

**Play:** https://woomars.github.io/tank/

**Controls**
- Turret: turn your body (the phone) left and right. Gun: tilt the phone up and down. Hold Precise for fine aiming; Recenter resets the reference. Tune the ratios in Settings on the start screen, on a practice range.
- Driving: the left half of the screen drives the left track, the right half the right track. Press to go forward, push up to speed up, push down to slow, stop and reverse.
- Fire shoots (5 s reload); Scope zooms in so you can correct by hand with the range marks — there is no auto-aim. Scout briefly reveals hidden enemies to your team.

Settings and language stay in your browser only. Matches connect phones directly (WebRTC) with no game server (only the initial handshake goes through the public PeerJS broker). A personal, non-commercial project. 3D rendering uses [Three.js](https://threejs.org/), phone-to-phone networking [PeerJS](https://peerjs.com/) and QR codes [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) by Kazuhiko Arase, all MIT-licensed (webrtc-adapter bundled in PeerJS is BSD-3-Clause); versions and copyright notices are in [vendor/LICENSES.md](vendor/LICENSES.md). Sounds are synthesized with Web Audio (no audio files), and the tanks, terrain and screens are drawn in code. Code and original artwork are under the MIT License ([LICENSE](LICENSE)); the third-party libraries follow their own licenses.

## 日本語

**戦車照準器** — スマホを戦車の照準器にして戦うチーム戦車戦です。体を回すと砲塔が回り、スマホを傾けると砲身が上下します。北チーム対南チームで最大3対3、ルーム番号やQRで友だちのスマホを集め、空き席はボットが入ります。ひとりでボットと遊ぶこともできます。スマホは横向きで持ち、iPhone はホーム画面に追加したアプリで開きます。開発中です。

**プレイ:** https://woomars.github.io/tank/

**操作**
- 砲塔: 体（スマホ）を左右に回す。砲身: スマホを上下に傾ける。「精密」を押している間はゆっくり動き、「リセンター」で基準をリセット。倍率はスタート画面の「設定」で練習場を見ながら調整します。
- 走行: 画面の左半分が左の履帯、右半分が右の履帯。押すと前進、上に押し上げると加速、下に押し下げると減速して後退。
- 「発射」で撃ち（装填5秒）、「スコープ」で拡大して距離目盛りで手動補正します。自動照準はありません。「偵察兵」は隠れた敵を一時的に見つけてチームに表示します。

設定と言語はお使いのブラウザにだけ残ります。対戦はゲームサーバーなしでスマホ同士を直接（WebRTC）つなぎます（最初の接続だけ PeerJS の公開仲介サーバーを経由）。個人の非商用プロジェクトです。3D描画は [Three.js](https://threejs.org/)、スマホ同士の接続は [PeerJS](https://peerjs.com/)、QRコードは [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator)（Kazuhiko Arase）を使い、いずれも MIT License です（PeerJS に同梱の webrtc-adapter は BSD-3-Clause）。バージョンと著作権表示は [vendor/LICENSES.md](vendor/LICENSES.md) にあります。音はファイルを使わず Web Audio で合成し、戦車・地形・画面はコードで描いています。コードと自作の画像は MIT License（[LICENSE](LICENSE)）、外部ライブラリはそれぞれのライセンスに従います。
