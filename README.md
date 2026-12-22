# Eşli batak

Dört kişilik online eşli (ihaleli) batak. Yükleme ve üyelik yok: masayı kur, linki gönder, otur.

- `engine.js`: kurallar, puanlama, bot
- `net.js`: çok oyunculu bağlantı. Sunucu yok; mesajlar herkese açık MQTT aktarıcılarından (EMQX, HiveMQ, shiftr.io) oda anahtarıyla şifreli geçer. Oyunu oyunculardan birinin cihazı yürütür, bağlantısı koparsa yedeği tutan başka bir cihaz devralır.
- `app.js`, `style.css`, `index.html`: arayüz

Oyunu yürüten ve yedeği tutan cihazlar teknik olarak bütün elleri bilir; arkadaş arası oyun içindir.

Test sayfaları bu depoda değil, projenin yerel klasöründeki `test` altındadır. Yerelde denemek için `powershell -File test\serve.ps1`, sonra `http://localhost:8123/`. Testler: `/test/engine.html` ve `/test/net.html?s=oyun,cokme,kopma` ya da `?s=sekme,yedek,arkaplan`.
