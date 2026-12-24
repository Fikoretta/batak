# Batak masası

Arkadaşlarla online eşli batak, üçlü gömmeli batak, 3-5-8, pişti ve 101 okey. Yükleme ve üyelik yok: masayı kur, linki gönder, otur. Masada sesli konuşulabilir. Oturmayan yancı istediği oyuncunun eline bakabilir; kime baktığı masada yazar.

- `engine.js`: kart oyunlarının kuralları, puanlama, maç (best of 3), bot
- `okey.js`, `okeyui.js`: 101 okeyin kuralları ve botu; ıstaka ve masası
- `net.js`: çok oyunculu bağlantı. Sunucu yok; mesajlar herkese açık MQTT aktarıcılarından (EMQX, HiveMQ, shiftr.io) oda anahtarıyla şifreli geçer. Oyunu oyunculardan birinin cihazı yürütür, bağlantısı koparsa yedeği tutan başka bir cihaz devralır.
- `ist.js`: oyun sonuçları ve istatistik
- `kagit.js`, `kart.wav`: kart atma sesi. Kayıtlar Kenney'nin "Casino Audio" paketinden (kenney.nl, CC0)
- `voice.js`, `ses.js`: sesli sohbet
- `app.js`, `style.css`, `index.html`: arayüz
- `kartlar.webp`: resimli kartlar

Oyunu yürüten ve yedeği tutan cihazlar teknik olarak bütün elleri bilir; arkadaş arası oyun içindir.

## İstatistik
Sunucu yoktur. En az iki kişinin oynadığı her oyunun sonucu masadaki cihazların tarayıcısında saklanır (oyuncu adları, puanlar, eller). Aynı odaya giren cihazlar eksik kayıtlarını şifreli kanaldan birbirinden tamamlar; bir kayıt yalnız o oyunun oyuncularıyla ya da o oyuncuların hepsiyle daha önce oynamış olanlarla paylaşılır. İstatistikler sayfasından Excel için CSV indirilir.

## Ses

Mikrofon yalnız düğmesine basınca açılır. Telefonlar birbirine doğrudan bağlanır (WebRTC, uçtan uca şifreli). Bunun için sese katılanların cihazları birbirinin IP adresini görür; adresi öğrenmek için Google ve Cloudflare'in STUN sunucularına sorulur. Doğrudan bağlantı kurulamazsa ses, oyunun şifreli kanalından telefon kalitesinde gider. Ses hiçbir yere kaydedilmez.

## Kart resimleri

Vale, kız ve papaz resimleri Adrian Kennard'ın [SVG iskambil kartlarından](https://www.me.uk/cards/) (CC0, kamu malı) alındı, renkleri değiştirildi.

## Test

Test sayfaları bu depoda değil, projenin yerel klasöründeki `test` altındadır. Yerelde denemek için `powershell -File test\serve.ps1`, sonra `http://localhost:8123/`. Testler: `/test/engine.html`, `/test/okey.html`, `/test/net.html?s=oyun,sekme` (öbür senaryolar: `cokme,yedek`, `kopma,arkaplan`, `takas`, `gomme`, `u358`, `pisti`, `okey`, `yanci`, `kayit`), sahte mikrofonlu Chrome ile `/test/ses.html`.
