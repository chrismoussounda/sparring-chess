# Changelog

## [0.5.0](https://github.com/chrismoussounda/sparring-chess/compare/v0.4.0...v0.5.0) (2026-12-29)


### Features

* **api:** build a camp programme for each player ([6eeabff](https://github.com/chrismoussounda/sparring-chess/commit/6eeabffc635f14be2f90699e9ac8a99a849abc06))
* **api:** give a camp programme positions to decide and games to play ([8704319](https://github.com/chrismoussounda/sparring-chess/commit/870431999e203b122bc36b8e868e4aee28976116))
* **db:** keep the exercises of a camp programme as attempts ([c604d8f](https://github.com/chrismoussounda/sparring-chess/commit/c604d8f4b9d754f4a5e509662fd33f6d87ea2d33))
* **db:** store camp programmes with their moves and cards ([8cea974](https://github.com/chrismoussounda/sparring-chess/commit/8cea974b9feae37662f3adbce1e25c84ad998da8))
* **shared:** describe a training camp as stages over an opening's lines ([06d91df](https://github.com/chrismoussounda/sparring-chess/commit/06d91dfb5daa7bd6fb3dab1b625d5cbb5047fb8f))
* **shared:** describe the decide, play and finish exercises of a camp ([0e4697b](https://github.com/chrismoussounda/sparring-chess/commit/0e4697b8ce4e05e4d7e0a8a3113d3c3e9b34e8c8))
* **shared:** scale a camp programme to the player and keep its own lines ([88010d7](https://github.com/chrismoussounda/sparring-chess/commit/88010d744274023b1100775a0ce8dc9446664742))
* turn the training camp into a programme built for each player ([ba12868](https://github.com/chrismoussounda/sparring-chess/commit/ba12868fca90c70b481ab2acac4ef9d2cf1bb256))
* **web:** bring a programme's drill back to the camp ([322ca69](https://github.com/chrismoussounda/sparring-chess/commit/322ca69c2c74dddff6ec6e91384ac1f52e46a60f))
* **web:** follow a camp programme on the training camp page ([f29ae31](https://github.com/chrismoussounda/sparring-chess/commit/f29ae3165992395ce15bbaeee8730ee55f1a9333))
* **web:** play the decide, play and finish stages of a camp programme ([897073a](https://github.com/chrismoussounda/sparring-chess/commit/897073a73d4715a35f025dbaaace5b3be95ea1e9))


### Bug Fixes

* **api:** stop the camp coach from arguing with its own plan ([8b495f8](https://github.com/chrismoussounda/sparring-chess/commit/8b495f8c24e76c2e1338d401a5f1adf6785a7064))
* **coach:** answer how to hold or win an endgame ([886b96a](https://github.com/chrismoussounda/sparring-chess/commit/886b96a707e17b6358fb045e313be177fdf03c4d))
* **db:** find the log entries of deleted rows by index ([c26c0ea](https://github.com/chrismoussounda/sparring-chess/commit/c26c0ea084563064a5593fdae80b5aaf394144f7))
* **db:** keep the trained card when two copies of a game merge ([00da133](https://github.com/chrismoussounda/sparring-chess/commit/00da1330f7f936ff4fdf034422f827eef1e0f20e))
* **db:** keep the training of a mistake both sides analysed ([2026e27](https://github.com/chrismoussounda/sparring-chess/commit/2026e27f7f4ed551af11ec7b5abae24fc837109f))
* keep the camp coach in line with its plan and speed up player deletion ([5e6721b](https://github.com/chrismoussounda/sparring-chess/commit/5e6721ba8cd2b52f45f67795529549a449da229a))
* open the menu sections on phones and answer endgame plans ([8b99183](https://github.com/chrismoussounda/sparring-chess/commit/8b9918333d62a5a7b2ef3cd8b465f178dc9b3f4b))
* **shared:** end a camp only once its lines are recalled a week later ([9fee48e](https://github.com/chrismoussounda/sparring-chess/commit/9fee48ecff7be32e39a7825784440fbe93f9fb49))
* **shared:** end a camp only once its lines are recalled a week later ([5839697](https://github.com/chrismoussounda/sparring-chess/commit/5839697a52e08879c00912926d5a518686c93948))
* **shared:** name checkmate when the camp judges a mating move ([1c52a1f](https://github.com/chrismoussounda/sparring-chess/commit/1c52a1f1d752fa48520d2970a583333462e1be72))
* **web:** keep other openings' ideas out of a programme's drill ([3d9702c](https://github.com/chrismoussounda/sparring-chess/commit/3d9702cd89d707de39028aaa88e148429a59a8b9))
* **web:** open the side menu with its sections on phones ([c379542](https://github.com/chrismoussounda/sparring-chess/commit/c379542994aa18f5180ca2ef3885accc779f78f3))

## [0.4.0](https://github.com/chrismoussounda/sparring-chess/compare/v0.3.0...v0.4.0) (2026-12-28)


### Features

* **api:** connect a desktop app to an account through the browser ([188f4a3](https://github.com/chrismoussounda/sparring-chess/commit/188f4a36c9eef48eaa4317ae0cd146164e6327f2))
* **api:** connect the desktop app to an online account ([2c9925c](https://github.com/chrismoussounda/sparring-chess/commit/2c9925c48dedc20c9bc43c2689a71b3ece5c408a))
* connect the desktop app to an online account ([09b1af8](https://github.com/chrismoussounda/sparring-chess/commit/09b1af8db38556f3db1c37b16a19e10ecd2393df))
* **db:** sync a database with an account in both directions ([71763b0](https://github.com/chrismoussounda/sparring-chess/commit/71763b08f559c6002dfdd19a560f1a58897dadad))
* **desktop:** build the app with the address of its website ([eed09e8](https://github.com/chrismoussounda/sparring-chess/commit/eed09e88d8cf7e6822fbfd90cdd1447c0827bc9a))
* **desktop:** let the page offer an update, now or when the app closes ([778341a](https://github.com/chrismoussounda/sparring-chess/commit/778341a78c5e655239ab65b406103d37ded8e2cb))
* show what is new in each version and let players choose when to update ([48744c9](https://github.com/chrismoussounda/sparring-chess/commit/48744c94717bfb88f6617642456f7acecb406b79))
* **web:** connect a computer from the browser and list the connected ones ([cb91cd8](https://github.com/chrismoussounda/sparring-chess/commit/cb91cd89311ff991e7a9261c6f2694756bf780a4))
* **web:** show the online account in the desktop app ([528e317](https://github.com/chrismoussounda/sparring-chess/commit/528e31739fbbe573fedf82269e68cac1c403c318))
* **web:** show what is new in each version ([6aac6e8](https://github.com/chrismoussounda/sparring-chess/commit/6aac6e8f08dd98fbb37518d899e9980629b2426d))
* **web:** tell what the online account brings ([7556eef](https://github.com/chrismoussounda/sparring-chess/commit/7556eef7bbe3dc70ab379928b770b7b0bb17e913))


### Bug Fixes

* **api:** remove the service worker left in the desktop app ([e2b33c2](https://github.com/chrismoussounda/sparring-chess/commit/e2b33c22eec10e5c761c0033cf3c142de9448638))
* **desktop:** delete the unprefixed programs early builds left behind ([a240566](https://github.com/chrismoussounda/sparring-chess/commit/a240566841c20575a89ea9d63e060312234e7396))
* **web:** unfold a menu section instead of opening its first page ([4abb676](https://github.com/chrismoussounda/sparring-chess/commit/4abb676a4a642cd30cbca92d36de74352036e780))

## [0.3.0](https://github.com/chrismoussounda/sparring-chess/compare/v0.2.0...v0.3.0) (2026-12-27)


### Features

* **api:** check a Lichess username before linking it and unlink a site ([b0f3a3a](https://github.com/chrismoussounda/sparring-chess/commit/b0f3a3ae4b851115b8a7c7e6cbdfe52918ed99e7))
* **api:** read text aloud with Google's Chirp 3 HD voices ([dcb875f](https://github.com/chrismoussounda/sparring-chess/commit/dcb875f6b41a5af893415ca43aa097fcad6de26b))
* complete the Lichess game import ([428f34d](https://github.com/chrismoussounda/sparring-chess/commit/428f34d470bfd4cabbd6f8dc8089369a28b678dc))
* natural coach voice ([9ae4977](https://github.com/chrismoussounda/sparring-chess/commit/9ae497741266c401074524044e2dad7961f94761))
* **web:** follow the import of each site, import older games and unlink ([acbd411](https://github.com/chrismoussounda/sparring-chess/commit/acbd411fdb7e4e11cbb79cb2fb2e8a48620b9de7))
* **web:** offer a natural coach voice to signed-in players ([15d1b96](https://github.com/chrismoussounda/sparring-chess/commit/15d1b963920b6b3ed0b0005e30d144e48abf7183))


### Bug Fixes

* **import:** lose no Lichess game and reach older ones ([a9df703](https://github.com/chrismoussounda/sparring-chess/commit/a9df703c35f096b214c3d8a629b757e882b832c0))

## [0.2.0](https://github.com/chrismoussounda/sparring-chess/compare/v0.1.0...v0.2.0) (2026-12-26)


### Features

* add a training camp to learn openings by position logic ([a465cf0](https://github.com/chrismoussounda/sparring-chess/commit/a465cf0a35db21be280fbc304a09149def49ac08))
* **api:** ask Maia for the camp branches when there is no explorer ([21cc121](https://github.com/chrismoussounda/sparring-chess/commit/21cc1218abfad3a7fb8187a8987019ebcf254c75))
* **api:** connect a Lichess account for the explorer ([8d345c5](https://github.com/chrismoussounda/sparring-chess/commit/8d345c5df2375ad8ecb898ec82e553ac059909bf))
* **api:** play a camp turn: judge the move, answer it, brief the next one ([a462b44](https://github.com/chrismoussounda/sparring-chess/commit/a462b4449faf7ff1f9f60913794f44d7ae0b9f96))
* **api:** save and grade camp positions to review ([0c69b53](https://github.com/chrismoussounda/sparring-chess/commit/0c69b53c7140f534de856b631b4f6ec66223c70d))
* **api:** save, list and drop the camps in progress ([331c5fe](https://github.com/chrismoussounda/sparring-chess/commit/331c5fe0cbafbb40826a68d9eadcb1f2aee0ba90))
* board controls, game review layout and Lichess account data ([ce21805](https://github.com/chrismoussounda/sparring-chess/commit/ce218058d0a5a8e0f58f04bf05849e1e6809e08e))
* **camp:** keep the camps in progress and resume them ([870d532](https://github.com/chrismoussounda/sparring-chess/commit/870d532d9e8afc3ab85b9a831c155136f62851c9))
* **db:** keep the camps in progress, one per set of settings ([e7cea0c](https://github.com/chrismoussounda/sparring-chess/commit/e7cea0cea9a1e49e1064c53687a912f4b449e1ca))
* **db:** store camp positions to review ([ee3325a](https://github.com/chrismoussounda/sparring-chess/commit/ee3325aa2d2e10d5208a0d676d8e4367dd8092f4))
* **desktop:** allow the Lichess explorer from the app ([5530a44](https://github.com/chrismoussounda/sparring-chess/commit/5530a4424a65fcd0df37406c5d6a988e6f2dd0f7))
* **desktop:** keep the connected Lichess account in the app data ([585516b](https://github.com/chrismoussounda/sparring-chess/commit/585516b8dc4a1ecb6eee1fbaa6ad314a91e8206f))
* **desktop:** open other sites in the system browser ([496c33d](https://github.com/chrismoussounda/sparring-chess/commit/496c33d204ce963d6f07b70503cc17a5a2ae888a))
* **shared:** add structure plans and judge a camp move by its logic ([d815536](https://github.com/chrismoussounda/sparring-chess/commit/d815536bd61c8f7cddc225082810694b661d9388))
* **shared:** describe a camp in progress and the settings that identify it ([562b170](https://github.com/chrismoussounda/sparring-chess/commit/562b17076084445f81cbc9b56d8a355b80b4c9ae))
* **shared:** word the camp coach from position facts ([64236fb](https://github.com/chrismoussounda/sparring-chess/commit/64236fbc98dd63025908b0140d1d49b1fb41c126))
* **tactics:** describe a position's structure and the principles a move follows ([3bd1ea2](https://github.com/chrismoussounda/sparring-chess/commit/3bd1ea2d2ca1b79a7371417363406b9972136a63))
* **web:** add the training camp page ([0cdddfb](https://github.com/chrismoussounda/sparring-chess/commit/0cdddfb39c077688dcd1f64af865a3dac168da21))
* **web:** choose the language in the settings ([0a2fdbf](https://github.com/chrismoussounda/sparring-chess/commit/0a2fdbff1a8498823a1ee9b23ad731a29a295416))
* **web:** connect Lichess from the account page on the desktop app ([d24d4cc](https://github.com/chrismoussounda/sparring-chess/commit/d24d4cc60b6f77f9841a193858f661026fa34d50))
* **web:** forget the Lichess account when deleting your data ([8bb64e3](https://github.com/chrismoussounda/sparring-chess/commit/8bb64e3e446638e58822a165afb4dcc4dfb24ce8))
* **web:** link the training camp from the home shortcuts ([230f430](https://github.com/chrismoussounda/sparring-chess/commit/230f430a05cecb36d140fdfc9d2e5eee0e64feb8))
* **web:** list the camps in progress and resume them ([53a9215](https://github.com/chrismoussounda/sparring-chess/commit/53a9215819488d9dc5328fc17ad94432a44bd7cf))
* **web:** offer to import the games of the explorer's Lichess account ([def46fa](https://github.com/chrismoussounda/sparring-chess/commit/def46fabe63013da7c6ab135bdc613a1ae60dd20))
* **web:** review studied camp positions ([3f88d08](https://github.com/chrismoussounda/sparring-chess/commit/3f88d084b7c6b6ea9c5adb88ba0e90d97b4ecb16))
* **web:** sum up the camp game by principle ([b97405b](https://github.com/chrismoussounda/sparring-chess/commit/b97405bf93ffd4018ec431768a4b74c1cc224d7f))
* **web:** tidy the game review layout ([66c8b15](https://github.com/chrismoussounda/sparring-chess/commit/66c8b15cd7a9fd9207ada87855321f332061e31c))


### Bug Fixes

* **api:** fail the camp turn when the engine finds no move ([9b13110](https://github.com/chrismoussounda/sparring-chess/commit/9b1311091425782a0d8cb214305af740575fd567))
* **api:** grade a camp card once even when two answers race ([625611e](https://github.com/chrismoussounda/sparring-chess/commit/625611eb065125df1b227d83c1d93cf4c93a0565))
* **api:** keep one camp card per position, whatever the move order ([e81412f](https://github.com/chrismoussounda/sparring-chess/commit/e81412f1935a0ac176127529d7bd218bf2aa77e0))
* **api:** never mark down the engine's own move or the opening being studied ([82bb32f](https://github.com/chrismoussounda/sparring-chess/commit/82bb32f59b98a13ce577b6b7fdba6057ec89ffce))
* **api:** stop waiting for a slow explorer in the camp ([7596813](https://github.com/chrismoussounda/sparring-chess/commit/7596813629813eb896a650ed523643adb2401d99))
* **camp:** keep a finished camp after a refresh ([d4451ba](https://github.com/chrismoussounda/sparring-chess/commit/d4451baf7a010f90a855cb431d552d4c7edb182e))
* **camp:** keep a finished camp and the setup choices after a refresh ([ea80bc1](https://github.com/chrismoussounda/sparring-chess/commit/ea80bc190f7d652771b094529f5d35ede9ea24cd))
* **camp:** leave a learned card's date alone when its branch is opened ([546d611](https://github.com/chrismoussounda/sparring-chess/commit/546d611acc247861444d41830085704452a0de7a))
* **desktop:** give a slow computer time to start the app ([fe04d00](https://github.com/chrismoussounda/sparring-chess/commit/fe04d00915639801a6809e5b469c13f4235539a2))
* **desktop:** keep the app's own links in the app ([be7bc84](https://github.com/chrismoussounda/sparring-chess/commit/be7bc84b50d3e0e5b81414d605166b3d113e3eca))
* **engine:** search each lesson try from an empty hash ([05987ea](https://github.com/chrismoussounda/sparring-chess/commit/05987eaa70b2174b7e3fdd6a879e55a6324727b9))
* **engine:** search each lesson try from an empty hash ([2df1ce9](https://github.com/chrismoussounda/sparring-chess/commit/2df1ce93fe76fcd42a478f84a3cadb2a2d6e9936))
* **lichess:** follow a sign-in until it ends ([8878892](https://github.com/chrismoussounda/sparring-chess/commit/88788926d3c10dd6dc6ba1e041628fbd871c9b9d))
* **lichess:** follow the explorer account through failures ([c1c6039](https://github.com/chrismoussounda/sparring-chess/commit/c1c6039b88464653b1ac5ba82fce8594e3decda6))
* **shared:** word the plans of two-sided structures without squares ([f49d3a8](https://github.com/chrismoussounda/sparring-chess/commit/f49d3a885785f4a3570ff2c6bffc9d6bfea28f6c))
* **tactics:** stop flagging sound opening moves as breaking a principle ([f52e1ee](https://github.com/chrismoussounda/sparring-chess/commit/f52e1eea367e4abedb56f92e4947213dc3681aa3))
* **voice:** never play a pawn for a piece name not understood ([70f593c](https://github.com/chrismoussounda/sparring-chess/commit/70f593cf478204d7c467dbd392060ae5236565a2))
* **voice:** play the piece that was named ([31adb03](https://github.com/chrismoussounda/sparring-chess/commit/31adb03ac84b689e76fc472bc76f89c7f3bfcc7e))
* **web:** accept only a card id in the camp review link ([4e3e5d1](https://github.com/chrismoussounda/sparring-chess/commit/4e3e5d1d9f45a9c78bf02e5f155e453dcd399158))
* **web:** call the camp's setup button New camp ([323af61](https://github.com/chrismoussounda/sparring-chess/commit/323af61383ea11cad340a4ad3674c07d343ae1fc))
* **web:** dock the microphone on the game and review screens ([c6a5653](https://github.com/chrismoussounda/sparring-chess/commit/c6a56534d41365fa82848b745793bbaa344c5a22))
* **web:** dock the microphone under the board on desktop ([67b8b33](https://github.com/chrismoussounda/sparring-chess/commit/67b8b333b237083168dce9c7581d993f0feeb1a3))
* **web:** grade a camp card only on the first answer from its position ([5824c7b](https://github.com/chrismoussounda/sparring-chess/commit/5824c7b4d4757937584799f2009819c140f333be))
* **web:** hold the camp board until the first turn answers ([fa93d28](https://github.com/chrismoussounda/sparring-chess/commit/fa93d28e90220d7034efe4e0683570122e7351fe))
* **web:** hold the camp board while a failed turn is shown ([b193f11](https://github.com/chrismoussounda/sparring-chess/commit/b193f1193f39be6386c2250cf84c908f6a459cff))
* **web:** keep the marks readable on the selected move ([0c1d6e2](https://github.com/chrismoussounda/sparring-chess/commit/0c1d6e2fdca292555280ce59f865abf3ec5c397b))
* **web:** keep the navigation steady on the menu's own pages ([c04c5e4](https://github.com/chrismoussounda/sparring-chess/commit/c04c5e492832aa3e200662420e6e791a48d6b070))
* **web:** keep the voice choices off the board and the game buttons uncut ([05cd890](https://github.com/chrismoussounda/sparring-chess/commit/05cd8901ddcbf959e552b6f1cacc903a37f20a8f))
* **web:** lay out the camp setup beside a board of the chosen opening ([f40aa9a](https://github.com/chrismoussounda/sparring-chess/commit/f40aa9afbe179f49ab416ad2807188d8c40c1195))
* **web:** let the camp setup scroll on a short screen ([dbf463c](https://github.com/chrismoussounda/sparring-chess/commit/dbf463cca5bd3c832d38ac2aa73f6958ff518bc1))
* **web:** name the training camp in the side menu and light up Train there ([e45e2a0](https://github.com/chrismoussounda/sparring-chess/commit/e45e2a0a0ab4d33d32bb3adc76107b9d6266f293))

## 0.1.0 (2026-12-21)


### Features

* version web and desktop together with release-please ([c853028](https://github.com/chrismoussounda/sparring-chess/commit/c8530282fa27e082d29ddef10528dffe0a4ce427))
* **web:** show the app version ([f6229d8](https://github.com/chrismoussounda/sparring-chess/commit/f6229d883d0c4cf0352166024e72b5f63bdf1ff3))
