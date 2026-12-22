# Batak masası

Arkadaşlarla online eşli batak, üçlü gömmeli batak, 3-5-8 ve pişti. Yükleme ve üyelik yok: masayı kur, linki gönder, otur. Masada sesli konuşulabilir.

- `engine.js`: dört oyunun kuralları, puanlama, maç (best of 3), bot
- `net.js`: çok oyunculu bağlantı. Sunucu yok; mesajlar herkese açık MQTT aktarıcılarından (EMQX, HiveMQ, shiftr.io) oda anahtarıyla şifreli geçer. Oyunu oyunculardan birinin cihazı yürütür, bağlantısı koparsa yedeği tutan başka bir cihaz devralır.
- `voice.js`, `ses.js`: sesli sohbet
- `app.js`, `style.css`, `index.html`: arayüz
- `kartlar.webp`: resimli kartlar

Oyunu yürüten ve yedeği tutan cihazlar teknik olarak bütün elleri bilir; arkadaş arası oyun içindir.

## Ses

Mikrofon yalnız düğmesine basınca açılır. Telefonlar birbirine doğrudan bağlanır (WebRTC, uçtan uca şifreli). Bunun için sese katılanların cihazları birbirinin IP adresini görür; adresi öğrenmek için Google ve Cloudflare'in STUN sunucularına sorulur. Doğrudan bağlantı kurulamazsa ses, oyunun şifreli kanalından telefon kalitesinde gider. Ses hiçbir yere kaydedilmez.

## Kart resimleri

Vale, kız ve papaz resimleri Adrian Kennard'ın [SVG iskambil kartlarından](https://www.me.uk/cards/) (CC0, kamu malı) alındı, renkleri değiştirildi.

## Test

Test sayfaları bu depoda değil, projenin yerel klasöründeki `test` altındadır. Yerelde denemek için `powershell -File test\serve.ps1`, sonra `http://localhost:8123/`. Testler: `/test/engine.html`, `/test/net.html?s=oyun,sekme` (öbür senaryolar: `cokme,yedek`, `kopma,arkaplan`, `takas`, `gomme`, `u358`, `pisti`), sahte mikrofonlu Chrome ile `/test/ses.html`.
