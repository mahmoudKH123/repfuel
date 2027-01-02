/**
 * Which picture a food gets, from its name, and which foods a typed sentence talks about. All of it runs on the phone,
 * offline. One rule everywhere: a picture is only used when the name is a sure match. The covered dish beats a wrong one.
 */

/**
 * Picture key: the phrases that mean it (English, Egyptian Arabic in Latin letters, Arabic). A line that starts with "-"
 * lists known foods there is NO picture for, so they never borrow a wrong one ("sweet potato" is not "potato").
 * Phrases are written the way norm() writes them: ه for ة, singular, no accents.
 */
const PHRASES = `eggs:egg,fried egg,omelette,omelet,beid,بيض,بيضه,بيضات,اومليت,اوملت,eggs benedict,poached egg,عجه,eggah,baladi egg,بيض بلدي,chicken egg,duck egg,بيض بط
scrambled:scrambled egg,egg scrambled
eggwhite:egg white,egg white omelette,egg white omelet,white of egg,بياض بيض,بياض البيض,liquid egg white
boiled:boiled egg,egg boiled,بيض مسلوق,hard boiled egg,soft boiled egg,deviled egg
breakfast:breakfast plate,breakfast platter,english breakfast,full english breakfast,american breakfast,فطار
baladi:baladi bread,baladi,bread,pita,pita bread,aish,3eish,eish,aish baladi,عيش,عيش بلدي,خبز,flatbread,khobz,khubz,عيش شامي,aish shami,shami bread,naan,naan bread,roti,chapati,paratha,focaccia,garlic naan,brown bread
toast:toast,توست,white bread,sliced bread,sandwich bread,toast bread,whole wheat bread,wholemeal bread,multigrain bread,rye bread,sourdough,sourdough bread,عيش توست,عيش سن
tortilla:tortilla,tortilla bread,tortilla wrap,saj bread
feteer:feteer,fiteer,feteer meshaltet,fiteer meshaltet,feteer meshaltit,فطير,فطير مشلتت,فطيره,rokak,roqaq,رقاق,filo,spanakopita,جلاش بالجبنه,goulash with cheese
foul:foul,ful,fool medames,ful medames,foul medames,fava bean,فول,ful medamis,foul with oil,فول بالزيت,فول مدمس,فول بالزيت الحار,fava,lima bean
taameya:taameya,taamia,taamiya,ta3meya,ta3miya,falafel,طعميه,فلافل,felafel,طعميه محشيه,taameya mahshya,crab cake,falafel plate
koshary:koshary,koshari,kushari,كشري
molokhia:molokhia,molokheia,molokhya,mulukhiyah,ملوخيه,ملوخيه بالفراخ,ملوخيه بالارانب,ملوخيه بالجمبري,molokheya
mahshi:mahshi,محشي
hawawshi:hawawshi,hawawshy,hawashi,حواوشي,هواوشي,hawawshi meat,calzone,meat pie,arayes,عرايس,sambousek,sambosa,samosa,سمبوسك,سمبوسه,empanada,cheese sambousek,meat sambousek,chicken pie,chicken pot pie,turnover
fasolia:fasolia,fasolya,green bean,فاصوليا,runner bean,فاصوليا خضرا,فاصوليا خضراء,asparagus,haricot vert
lentil:lentil soup,shorbet ads,shorbet adas,adas soup,ads soup,شوربه عدس,عدس,lentil,adas,ads,red lentil,lentil stew,daal,dal,dhal,pumpkin soup,عدس بجبه,tomato soup,tomato basil soup,butternut squash soup,carrot soup,sweet potato soup,شوربه طماطم,شوربه قرع,squash soup
chickensoup:chicken soup,chicken noodle soup,chicken vermicelli soup,shorbet ferakh,شوربه فراخ,شوربه دجاج,chicken broth,chicken stock,bone broth,cream of chicken soup,cream chicken soup,شوربه,soup,شوربه لسان عصفور,cup a soup,vegetable soup,onion soup,french onion soup,minestrone,corn soup,chicken and corn soup,chowder,corn chowder,شوربه خضار,ramadan soup,orzo soup,chicken mushroom soup
salad:salad,cucumber salad,green salad,garden salad,vegetable salad,baladi salad,salata,salata baladi,salata khadra,سلطه,سلطه خضرا,سلطه خضراء,سلطه بلدي,fattoush,فتوش,tabbouleh,tabouleh,تبوله,side salad,mixed salad,chopped salad,rocket salad,cobb salad,quinoa salad,green leaf,سلطات,mixed green,lentil salad,chickpea salad,beetroot salad,spinach salad,kale salad,avocado salad,waldorf salad,shrimp salad,steak salad,salmon salad
cucumbertomato:cucumber and tomato,tomato and cucumber,cucumber tomato,tomato cucumber,cucumber tomato salad,tomato cucumber salad,cucumber and tomato salad,tomato and cucumber salad,خيار وطماطم,طماطم وخيار
rice:rice,white rice,roz,رز,ارز,basmati rice,basmati,jasmine rice,steamed rice,long grain rice,رز ابيض,رز بسمتي,ارز ابيض,رز مصري
brownrice:brown rice,brown basmati rice,رز بني,ارز بني
ricepudding:rice pudding,roz bel laban,roz be laban,رز بلبن,رز باللبن,ارز بلبن,ارز باللبن,mehalabeya,mehalabia,mahalabia,muhallebi,مهلبيه,vanilla pudding,pudding,custard,كاسترد,panna cotta,chia pudding,risotto,mushroom risotto,tapioca,tapioca pudding,mango sticky rice,sticky rice
kabsa:kabsa,chicken kabsa,kabsa rice,chicken kabsa rice,كبسه,كبسه فراخ,كبسه دجاج,mandi,chicken mandi,meat mandi,مندي,مندي فراخ,مندي لحمه,mandi rice,meat kabsa,beef kabsa,kabsa laham,كبسه لحمه,كبسه لحم,bukhari rice,بخاري,maqluba,maklouba,مقلوبه,jollof rice,paella,machboos,spanish rice,freekeh,فريك
vermicelli:vermicelli rice,rice vermicelli,rice with vermicelli,roz bel shaareya,رز بالشعريه,rice pilaf,pilaf,رز بشعريه,fried rice,egg fried rice,chicken fried rice,shrimp fried rice,vegetable fried rice,saffron rice,yellow rice
pasta:pasta,penne,penne pasta,macarona,makarona,macaroni,مكرونه,pasta red sauce,red sauce pasta,macaroni red sauce,tomato sauce pasta,مكرونه صلصه,مكرونه بالصلصه,مكرونه حمرا,fusilli,rigatoni,farfalle,penne arrabbiata,arrabiata,arrabbiata,pasta arrabbiata,pink sauce pasta,pasta pink sauce,marinara pasta,pasta marinara,gnocchi,ravioli,tortellini,tuna pasta,shrimp pasta,seafood pasta,chicken pasta,pasta salad,pesto pasta,pasta pesto,vegetable pasta,باستا,مكرونه قلم,مكرونه ريد صوص,مكرونه حمراء,orzo,pasta napolitana,لسان عصفور,cannelloni,spinach ricotta ravioli
alfredo:alfredo,alfredo pasta,pasta alfredo,chicken alfredo,chicken alfredo pasta,chicken pasta alfredo,fettuccine,fettuccine alfredo,chicken fettuccine alfredo,white sauce pasta,pasta white sauce,chicken white sauce pasta,creamy pasta,الفريدو,مكرونه الفريدو,مكرونه وايت صوص,مكرونه بالوايت صوص,مكرونه صوص ابيض,مكرونه بالكريمه,carbonara,pasta carbonara,spaghetti carbonara,mac and cheese,mac n cheese,macaroni and cheese,macaroni cheese,mac cheese,tagliatelle,linguine,mushroom pasta,creamy mushroom pasta,chicken fettuccini,fettuccini,cheese pasta,cacio e pepe,aglio e olio,spaghetti aglio e olio,four cheese pasta,truffle pasta,pasta with cheese sauce,macaroni with cheese sauce,seafood linguine
bechamel:macarona bechamel,makarona bechamel,macaroni bechamel,pasta bechamel,bechamel pasta,مكرونه بشاميل,مكرونه بالبشاميل,macarona bel bechamel,makarona bel bechamel,negresco,نجرسكو,pastitsio,مكرونه فرن,makarona forn,macarona bil bechamel
chickenrice:chicken and rice,half chicken and rice,half chicken with rice,half grilled chicken and rice,half grilled chicken with rice,chicken rice,chicken with rice,rice and chicken,rice with chicken,chicken plate,chicken tikka plate,chicken with white rice,chicken and rice bowl,chicken rice bowl,رز بالفراخ,hainanese chicken rice
tacobowl:taco bowl,chicken taco bowl,burrito bowl,chicken burrito bowl,poke bowl,poke,chicken bowl,rice bowl,salad bowl,buddha bowl,bibimbap,power bowl,protein bowl,chicken salad bowl
katsu:katsu,chicken katsu,katsu chicken,katsu chicken bowl,chicken katsu bowl,katsu bowl,katsu curry,chicken katsu curry
chicken:chicken,تشيكن,chicken breast,half chicken breast,grilled chicken,ferakh,فراخ,دجاج,فراخ مشويه,honey mustard chicken,chicken fillet,chicken breast fillet,shredded chicken,chicken shish,فراخ صدور,صدور فراخ,صدور,صدر فراخ,boneless chicken,chicken steak,chicken cube,chicken meat,firakh,frakh,farkha,صدر فرخه,صدور فرخه,chicken marsala,chicken piccata,chicken cacciatore,بيكاتا,chicken florentine
halfchicken:half chicken,half grilled chicken,grilled half chicken,half charcoal chicken,charcoal chicken,rotisserie chicken,نص فرخه,نص فرخه مشويه,فرخه مشويه,roast chicken,whole chicken,whole grilled chicken,roasted chicken,whole roast chicken,فراخ علي الفحم,فراخ مشويه علي الفحم,فرخه,فراخ شوايه,فراخ الشوايه,chicken quarter,quarter chicken,ربع فرخه,peri peri chicken,nando,nandos,rabbit,ارانب,ارنب,roast turkey,whole turkey,turkey leg,نص دجاجه,quail,سمان
friedchicken:fried chicken,crispy fried chicken,broasted chicken,broast,kfc,بروست,فراخ مقليه,فراخ بروست,broasted,بروستد,kentucky,كنتاكي,chicken drumstick,drumstick,فراخ كرسبي,فراخ محمره,korean fried chicken,chicken bucket,air fried chicken,دجاج مقلي,دجاج محمر
strips:fried chicken strip,fried chicken nugget,popcorn chicken,chicken popcorn,فراخ بانيه,فراخ بانيه مقليه,chicken strip,strip,chicken nugget,nugget,mcnugget,chicken mcnugget,ناجتس,breaded chicken,breaded chicken fillet,chicken tender,بانيه,pane,schnitzel,chicken schnitzel,chicken pane,chicken panne,panne,chicken escalope,escalope,اسكالوب,اسكالوب فراخ,cordon bleu,chicken cordon bleu,كوردون بلو,chicken kiev,crispy strip,crispy chicken strip,chicken bite,tender,chicken finger,fish finger,fish stick,استربس,ستربس,كرسبي,فراخ استربس,chicken milanese,mozzarella stick,spring roll,egg roll,croquette,potato croquette,churro,arancini,battered fish,jalapeno popper,قرص سمك
sandwich:chicken sandwich,chicken honey mustard sandwich,chicken burger,chickenburger,zinger,zinger burger,mcchicken,chicken whopper,fried chicken sandwich,crispy chicken sandwich,grilled chicken sandwich,chicken fillet sandwich,زنجر,ماك تشيكن,sandwich,chicken panini,chicken mayo sandwich,crispy chicken,mcroyale chicken,chicken royale,chicken royal,big tasty chicken,chicken mac,chicken big mac,chicken ranch sandwich,chicken cheese sandwich,ساندوتش فراخ,سندوتش فراخ,ساندوتش,سندوتش,shish tawook sandwich,ساندوتش بانيه,ساندوتش شيش,sub sandwich,italian sub,sub
tunasandwich:tuna sandwich,tuna melt
turkeysandwich:turkey sandwich,turkey breakfast sandwich,smoked turkey sandwich,turkey cheese sandwich,turkey and cheese sandwich,ham and cheese sandwich,ham cheese sandwich,ham sandwich,ham and cheese toastie,turkey toast
eggsandwich:turkey omelette sandwich,turkey egg sandwich,turkey and egg sandwich,egg and turkey sandwich,egg sandwich,egg and cheese sandwich,egg cheese sandwich,egg mcmuffin,egg muffin,ساندوتش بيض,سندوتش بيض,egg salad sandwich,breakfast sandwich
shawerma:shawarma,shawerma,shawrma,chicken shawarma,chicken shawerma,chicken shawrma,shawarma sandwich,shawerma sandwich,shawrma sandwich,chicken shawarma sandwich,chicken shawerma sandwich,chicken shawrma sandwich,shawarma wrap,shawerma wrap,chicken shawarma wrap,chicken shawerma wrap,chicken wrap,شاورما,شاورما فراخ,chicken caesar wrap,caesar wrap,tortilla wrap chicken,chicken tortilla,twister,twister wrap,grilled chicken wrap,شاورما دجاج,shawarma plate,shawarma rice,صاروخ شاورما,wrap,gyro,chicken gyro,falafel wrap
beefshawerma:beef shawarma,beef shawerma,beef shawrma,meat shawarma,meat shawerma,meat shawrma,beef shawarma sandwich,beef shawerma sandwich,beef shawarma wrap,beef shawerma wrap,meat shawarma sandwich,meat shawerma sandwich,شاورما لحمه,شاورما لحم,lamb shawarma,lamb shawerma,beef wrap,shawerma lahma,doner,beef doner,beef gyro,steak wrap,philly cheese steak,philly cheesesteak,cheese steak,cheesesteak,steak sandwich,beef sandwich,roast beef sandwich
burger:burger,beef burger,cheeseburger,cheese burger,beefburger,hamburger,big mac,bigmac,whopper,quarter pounder,mcroyal,mcroyale,mcdouble,big tasty,smashburger,برجر,بيرجر,برجر لحمه,همبرجر,همبورجر,بيج ماك,بيج تيستي,وابر,slider,royal cheese,cheese royal,باربر,برغر,برجر جبنه
fishburger:fish burger,fish fillet burger,filet o fish,fillet o fish,fish sandwich,fish fillet sandwich,برجر سمك,سمك برجر,ساندوتش سمك,سندوتش سمك
veggieburger:veggie burger,vegetable burger,vegan burger,vegetarian burger,falafel burger,برجر نباتي,برجر خضار
clubsandwich:club sandwich,chicken club sandwich,chicken club,turkey club sandwich,turkey club,كلوب ساندوتش,كلوب سندوتش,blt,blt sandwich
curry:curry,chicken curry,curry chicken,chicken tikka masala,tikka masala,chicken masala,butter chicken,كاري,فراخ كاري,كاري فراخ,دجاج كاري,فراخ بالكاري,دجاج بالكاري,chicken korma,korma,beef curry,lamb curry,shrimp curry,fish curry,thai curry,green curry,thai green curry,red curry,thai red curry,vindaloo,chicken vindaloo,madras,jalfrezi,chicken jalfrezi,rogan josh,panang curry,massaman curry,paneer tikka masala,chicken tagine,beef rendang,rendang,tagine,lamb tagine,paneer butter masala
onionrings:onion ring,حلقات بصل,حلقات البصل
pizza:pizza,margherita pizza,pizza margherita,cheese pizza,بيتزا,بيتسا,manakish,مناقيش,pide,flatbread pizza,فطيره بيتزا,margherita,مارجريتا
tuna:tuna,tuna fish,تونه,tuna can,canned tuna,tuna steak,tuna chunk,تونا
fish:fish,grilled fish,tilapia,bolti,سمك,سمك مشوي,bouri,mullet,sea bass,seabass,sea bream,seabream,denise,denis,mackerel,makarel,بوري,قاروص,دنيس,ماكريل,trout,grouper,snapper,وقار,مكرونه سمك,bolti mashwy,samak,samak mashwy,smoked fish,grilled sea bass,بلطي مشوي,سمك بلطي مشوي,grilled bolti,grilled tilapia
shrimp:shrimp,prawn,جمبري,gambari,gambary,gambri,fried shrimp,breaded shrimp,popcorn shrimp,shrimp tempura,scampi,جمبري مقلي,king prawn,tiger prawn,lobster,crab,crawfish,lobster tail,استاكوزا,كابوريا,seafood platter,seafood,سي فود
salmon:salmon,salmon fish,salmon steak,سلمون,سالمون,smoked salmon,salmon fillet,سلمون مدخن
fesikh:fesikh,feseekh,fseekh,fesikh fillet,فسيخ
liver:liver,chicken liver,kebda,كبده,كبده فراخ,كبده وقوانص
beef:beef,beef cube,meat,lahma,لحمه,beef stew,brisket,beef brisket,roast beef,pulled beef,beef chunk,beef stroganoff,stroganoff,veal,بتلو,lamb meat,lahma mohammara,لحمه محمره,لحمه مسلوقه,lahma maslouka,pot roast,braised beef,beef tip,osso buco,goulash stew,beef goulash,shawarma meat,صينيه بطاطس باللحمه,بطاطس باللحمه
mince:minced beef,beef mince,mince,minced meat,لحمه مفرومه,ground beef,ground meat,minced lamb,minced turkey,ground turkey,minced chicken,ground chicken,lean ground beef,lean minced beef,مفرومه,لحم مفروم,chili con carne,bolognese sauce,beef chili,bolognese
kofta:kofta,beef kofta,kofta beef,kofta kebab,كفته,كفته مشويه,lamb kofta,meatball,meat ball,chicken kofta,كفته حاتي,كفته داوود باشا,كفته داود باشا,ćevapi,كفته فراخ
steak:steak,prime rib,beef steak,ribeye,ribeye steak,sirloin steak,fillet steak,ستيك,sirloin,rump steak,filet mignon,entrecote,tenderloin,beef tenderloin,beef fillet,rib eye,t bone,t bone steak,new york strip,striploin,tomahawk,flank steak,skirt steak,picanha,rosbif,روزبيف,ستيك لحمه,bifteck,بفتيك,beef wellington
sausage:sausage,beef sausage,sogok,sogo2,سجق,frankfurter,bratwurst,sojok,sogo,sausage link,breakfast sausage,chicken sausage,sausage roll
turkey:turkey,turkey slice,turkey breast,roast turkey slice,roast turkey breast,smoked turkey,turkey ham,turkey breast slice,ديك رومي,ديك رومي مدخن,cold cut,deli turkey,turkey bacon
pastirma:pastirma,basterma,bastirma,basturma,بسطرمه,bresaola,beef jerky,jerky,prosciutto,بسطرمه بالبيض
yogurt:yogurt,yoghurt,greek yogurt,zabadi,high protein plain,زبادي,activia,skyr,زبادي يوناني,danone,yoghurt drink,yogurt drink,tzatziki,raita,zabady,زبادي خلاط,quark,لبن زبادي,اكتيفيا
cheese:cheese,white cheese,feta,gebna,جبنه,feta cheese,جبنه بيضا,جبنه بيضاء,جبنه فيتا,goat cheese,brie,camembert,جبنه قديمه,gebna adeema,gebna beida,gebna beda,جبنه اسطنبولي,جبنه برميلي,tofu,paneer
creamcheese:cream cheese,philadelphia,philadelphia cheese,philadelphia cream cheese,جبنه كريمي,kiri,kiri cheese,laughing cow,laughing cow cheese,triangle cheese,cheese triangle,cheese spread,spreadable cheese,la vache qui rit,mascarpone,sour cream,whipped cream,whipping cream,qeshta,eshta,ashta,قشطه,كيري,جبنه كيري,جبنه مثلثات,جبنه نستو,لافاش كيري,ساور كريم,كريم شانتيه
mozzarella:mozzarella,mozzarella cheese,موتزاريلا,موتزريلا,موزاريلا,shredded cheese,grated cheese
cottage:cottage cheese,karish cheese,areesh cheese,gebna areesh,gebna karish,جبنه قريش,قريش,ricotta,ricotta cheese,cottage
milk:milk,laban,لبن,حليب,almond milk,oat milk,soy milk,soya milk,coconut milk,rice milk,laban rayeb,rayeb,لبن رايب,رايب,buttermilk,butter milk,kefir,condensed milk,evaporated milk,lactose free milk,ayran,عيران,cooking cream,كريمه طبخ,juhayna milk,pina colada
tea:tea,tea with milk,shay bel laban,شاي بلبن,shay,شاي
blacktea:black tea,red tea,shay sada,شاي احمر,شاي اسود,شاي ساده,earl grey,english breakfast tea,lipton,lipton tea,tea bag,شاي بالنعناع,شاي نعناع,ginger tea,cinnamon tea,شاي فتله,lemon tea,شاي بلمون,شاي بالليمون,tea without sugar,tea no sugar,قرفه,cinnamon drink
coffee:coffee,black coffee,turkish coffee,ahwa,قهوه,قهوه تركي,americano,filter coffee,drip coffee,long black,instant coffee,black americano,decaf,decaf coffee,قهوه ساده,قهوه مظبوط,قهوه زياده,قهوه سوده,اميركانو,امريكانو,مظبوط,v60,pour over,french coffee,قهوه فرنساوي
latte:latte,قهوه بلبن,قهوه باللبن,قهوه بحليب,قهوه بالحليب,cafe latte,coffee latte,latte coffee,macchiato,caramel macchiato,cappuccino,milk coffee,coffee milk,لاتيه,كابتشينو,كابوتشينو,flat white,almond milk latte,oat milk latte,soy milk latte,nescafe,نسكافيه,3 in 1,mochaccino,cortado,cafe au lait,cafe con leche,chai latte,chai,mocha,نسكافيه بلبن,coffee mix,كوفي ميكس,cappucino,karak,شاي كرك,spanish late
water:water,mineral water,still water,water bottle,bottle water,bottled water,مياه,ميه,مياه معدنيه,tap water,dasani,aquafina,nestle water,baraka,evian,sparkling mineral water,مياه غازيه طبيعيه,coconut water,مايه
cola:cola,coca cola,coke,pepsi,كولا,كوكاكولا,كوكا كولا,بيبسي,pepsi max,pepsi diet,coke zero,cola zero,dr pepper,كوكا,بيبسي دايت,coca,root beer,v cola,cocacola
juice:orange juice,peach juice,juice,عصير برتقال,carrot juice,pineapple juice,tangerine juice,mandarin juice,apricot juice,cocktail juice,عصير جزر,عصير,عصير اناناس,عصير كوكتيل,كوكتيل,qamar el din,amar el din,قمر الدين,multivitamin juice
lemonwater:lemon water,water with lemon,pre workout drink,preworkout drink,lemonade,lemon juice,عصير لمون,عصير ليمون,لمون,ليموناده,lime juice,limeade,sobia,سوبيا
mango:mango,مانجو,مانجا
banana:banana,موز,موزه
apple:apple,تفاح,تفاحه,green apple,red apple,granny smith,gala apple,fuji apple,تفاح اخضر,تفاح احمر
orange:orange,برتقال,برتقاله,mandarin,tangerine,clementine,satsuma,يوسفي,يوسفندي,grapefruit,نافل,navel orange,blood orange
avocado:avocado,افوكادو
watermelon:watermelon,batikh,battikh,bateekh,بطيخ,water melon
strawberries:strawberry,strawberries,farawla,فراوله
grapes:grape,green grape,عنب,red grape,black grape,seedless grape,عنب احمر,عنب اسود
tomato:tomato,tamatem,طماطم,cherry tomato,sun dried tomato,بندوره
onion:onion,brown onion,white onion,بصل,red onion,spring onion,green onion,caramelized onion,بصله
pepper:green pepper,bell pepper,green bell pepper,capsicum,فلفل اخضر,فلفل رومي,jalapeno,فلفل الوان,فلفل
corn:corn,sweet corn,corn on the cob,ذره,ذره مشويه,grilled corn,دره,دره مشويه,دره مشوي,ذره مشوي
nuts:mixed nut,nut,مكسرات,trail mix,hazelnut,بندق,macadamia,macadamia nut,brazil nut,nut mix
dates:date,tamr,balah,بلح,تمر,medjool,medjool date,date fruit,بلح زغلول,رطب,تمره,بلحه,prune,قراصيا
potato:potato,roast potato,potato wedge,batates,بطاطس,baked potato,jacket potato,new potato,boiled potato,wedge,potato slice,batates mashweya,batates mashwya,بطاطس مشويه,بطاطس مسلوقه,batates bel forn,potato gratin,rosti,roasted potato,potato skin,hash brown
fries:frie,french frie,potato frie,finger frie,فرايز,بطاطس محمره,بطاطس مقليه,بطاطس فرايز,batates mohammara,batates me7ammara,chili fries,cheese frie,poutine,steak frie,steak fries
sweetfries:sweet potato frie
sweetpotato:sweet potato,batata,بطاطا,batata mashweya,batata mashwya,yam,بطاطا مشويه
hummus:hummus,houmous,hommos,حمص بطحينه,حمص بالطحينه,homos,humus,hommus,muhammara,mesabaha,musabaha
granola:granola,muesli,trail granola,granola cereal
oats:oat,oatmeal,porridge,شوفان,overnight oat,rolled oat,quaker,quaker oat,oat bran
pops:choco pop,coco pop,chocolate cereal,كوكو بوبس,nesquik,nesquik cereal,cocoa pops,cocoa puff
cerelac:cerelac,سيريلاك
honey:honey,3asal,عسل,maple syrup,golden syrup,agave,agave syrup,molasses,black honey,عسل اسود,عسل نحل,pancake syrup
spread:chocolate spread,hazelnut spread,nutella,lotus spread,chocolate hazelnut spread,نوتيلا,chocolate mousse,chocolate pudding,chocolate custard,chocolate dip
peanutbutter:peanut butter,زبده فول سوداني,زبده الفول السوداني,almond butter,cashew butter,nut butter,بينت بتر
ketchup:ketchup,كاتشب,hot sauce,sriracha,tabasco,sweet chili sauce,sweet chilli sauce,chili sauce,chilli sauce,salsa,tomato sauce,tomato paste,marinara,marinara sauce,pizza sauce,pasta sauce,buffalo sauce,tomato ketchup,كاتشاب,شطه,صلصه,صلصه طماطم
bbq:bbq sauce,barbecue sauce,barbeque sauce,صوص باربكيو,باربكيو
mayo:mayo,garlic mayo,mayonnaise,مايونيز,ranch,ranch sauce,ranch dressing,ranch dip,caesar dressing,tartar sauce,tartare sauce,aioli,garlic aioli,رانش,مايونيز لايت,light mayonnaise,blue cheese dressing
soysauce:soy sauce,soya sauce,oyster sauce,صويا صوص,صوص صويا,teriyaki sauce,worcestershire sauce,balsamic,balsamic vinegar,دبس رمان,pomegranate molasses
burgersauce:burger sauce,texas sauce,thousand island,thousand island sauce,special sauce,صوص برجر,cocktail sauce,big mac sauce,spicy mayo,chipotle mayo,chipotle sauce
toum:toum,tomeya,tomeyya,garlic dip,garlic sauce,toum garlic dip,توميه,ثوميه
ghee:ghee,samna,samna baladi,سمنه,سمن,سمنه بلدي,clarified butter,lard
oil:oil,olive oil,corn oil,avocado oil,زيت زيتون,زيت,sunflower oil,vegetable oil,canola oil,sesame oil,cooking oil,زيت ذره,زيت عباد,coconut oil
bar:bar,protein bar,whey protein bar,snickers,chocolate bar,mars,mars bar,bounty,milky way,energy bar,granola bar,cereal bar,quest bar,barebell,سنيكرز,مارس,بونتي,بروتين بار
chunk:protein chunk,chocolate protein chunk,energy ball,protein ball
jelly:jelly,protein jelly,jello,جيلي,gelatin
whey:whey,whey protein,protein powder,protein scoop,scoop protein,mass gainer,gainer,casein,isolate,protein isolate,whey isolate,iso100,creatine,milk powder,powdered milk,لبن بودره,واي بروتين,bcaa
shake:protein shake,shake,chocolate shake,chocolate milkshake,ميلك شيك شوكولاته,oreo milkshake,protein drink
vanillashake:vanilla milkshake,vanilla shake,vanilla protein shake,milkshake,milk shake,ميلك شيك,ميلكشيك,caramel milkshake,banana milkshake,lotus milkshake,banana milk,لبن موز,موز بلبن,موز باللبن
strawberryshake:strawberry shake,strawberry milkshake,strawberry protein shake,strawberry milk,ميلك شيك فراوله,strawberry smoothie,berry smoothie,mixed berry smoothie,فراوله بلبن,فراوله باللبن
icecream:ice cream,chocolate ice cream,ايس كريم,ايس كريم شوكولاته,gelato,ايسكريم,chocolate gelato,magnum
vanillaicecream:vanilla ice cream,ايس كريم فانيليا,sundae,mcflurry,soft serve,vanilla gelato,ice cream sundae,ايسكريم فانيليا,frozen yogurt,froyo,sorbet,lemon sorbet,mango ice cream,pistachio ice cream,banana ice cream,mango sorbet,caramel ice cream,coconut ice cream,banana split
brownie:brownie,fudge,براونيز,براوني
poundcake:pound cake,vanilla pound cake,vanilla cake,sponge cake,cake,banana bread,banana cake,lemon cake,orange cake,marble cake,loaf cake,كيك,كيكه,كيكه برتقال,english cake,coffee cake,birthday cake,madeira cake,carrot cake,vanilla sponge,swiss roll,angel cake,victoria sponge,كيكه جزر,shortcake,strawberry shortcake
wafer:wafer,wafer roll,twix,kitkat,kit kat,wafer biscuit,loacker,ويفر,تويكس,كيت كات
basbousa:basbousa,basboosa,بسبوسه,harissa,namoura,بسبوسه بالقشطه
kunafa:kunafa,konafa,kunafeh,knafeh,كنافه,künefe,kunefe,konafa nabulsia,كنافه بالمانجا,kunafa nutella
cookies:cookie,chocolate chip cookie,choc chip cookie,كوكيز,cookie dough,chips ahoy,كوكي,macaron,gingerbread,gingerbread cookie
chocolate:chocolate,almond chocolate,chocolate with almond,dark chocolate,milk chocolate,dairy milk,cadbury dairy milk,شوكولاته,شيكولاته,galaxy,galaxy chocolate,m and m,ferrero rocher,ferrero,toblerone,lindt,kinder,kinder bueno,hershey,maltesers,corona chocolate,جلاكسي,شوكولاطه,شيكولاطه
croissant:croissant,كرواسون,pain au chocolat,كرواسان,كروسون,باتيه,puff pastry,cinnamon roll,cinnabon,danish,danish pastry,سينابون
pancakes:pancake,protein pancake,بان كيك,بانكيك,crumpet,بان كيكس
donut:donut,doughnut,دونات,دوناتس,دونتس,berliner,krispy kreme donut,eclair
bakerolz:bake rolz,bake rolz sweet chilli,bakerolz,bake roll,bagel chip,bread chip
puffs:puff,protein puff,cheese puff,cheetos,cheeto,شيتوس,karate
chips:chip,potato chip,crisp,potato crisp,chipsy,lay,lay chip,شيبس,شيبسي,doritos,pringles,lays,tortilla chip,nacho,corn chip,takis,sun bite,sunbites,kettle chip,بطاطس شيبسي,دوريتوس,تايجر,tiger chip,salt and vinegar chip,nacho with cheese,guacamole with chip
popcorn:popcorn,فشار,caramel popcorn,microwave popcorn,بوشار
ricecake:rice cake,corn cake,corn thin
greentea:green tea,green tea with mint,شاي اخضر,mint tea,peppermint tea,chamomile,chamomile tea,herbal tea,jasmine tea,ينسون,yansoon,anise,anise tea,نعناع,اعشاب,babunag,بابونج,moringa,lemongrass tea
icedtea:iced tea,ice tea,lemon iced tea,lemon ice tea,peach iced tea,peach ice tea,ايس تي,شاي مثلج,iced black tea,iced green tea,lipton ice tea,fuze tea,kombucha
karkade:karkade,karkadeh,karkadee,hibiscus,hibiscus tea,hibiscus juice,hibiscus drink,كركديه,grape juice,pomegranate juice,cranberry juice,cherry juice,beetroot juice,beet juice,عصير رمان,عصير عنب,blueberry juice,berry juice,vimto,فيمتو
hotchocolate:hot chocolate,hot cocoa,هوت شوكليت,شوكولاته ساخنه,cocoa,cacao,nesquik drink,milo,كاكاو,ovaltine
chocolatemilk:chocolate milk,choc milk,لبن بالشوكولاته,لبن شوكولاته,choco milk
icedcoffee:iced coffee,ice coffee,iced latte,ice latte,iced coffee latte,ايس كوفي,ايس لاتيه,قهوه مثلجه,iced mocha,iced americano,iced macchiato,iced cappuccino,frappuccino,frappe,cold brew,iced spanish latte,iced nescafe,فرابيه,ايس موكا,affogato
espresso:espresso,double espresso,espresso shot,اسبريسو,ristretto,lungo,double shot,macchiato espresso,nespresso
sahlab:sahlab,sahlap,sahlep,salep,سحلب
mangojuice:mango juice,عصير مانجو,عصير مانجا,mango smoothie,mango lassi,mango nectar,peach smoothie
guavajuice:guava juice,عصير جوافه
applejuice:apple juice,عصير تفاح,white grape juice,pear juice,apple cider,hot apple cider
strawberryjuice:strawberry juice,عصير فراوله
watermelonjuice:watermelon juice,عصير بطيخ
avocadojuice:avocado juice,عصير افوكادو,avocado smoothie,avocado shake,matcha latte,matcha,iced matcha,iced matcha latte,ماتشا
sugarcane:sugarcane juice,sugar cane juice,sugarcane,sugar cane,asab,aseer asab,3aseer asab,عصير قصب,قصب,cane juice,fresh cane juice
lemonmint:lemon mint,lemon mint juice,lemon and mint,mint lemonade,mint lemon juice,ليمون نعناع,ليمون بالنعناع,لمون بالنعناع,عصير ليمون بالنعناع,mojito,virgin mojito,موهيتو,green juice,celery juice,kiwi juice,detox juice,cucumber juice,lemon with mint,lemon and mint juice
tamrhindi:tamr hindi,tamr hendi,tamarind juice,tamarind drink,تمر هندي
soda:sprite,7up,7 up,seven up,lemon soda,lime soda,lemon lime soda,sparkling water,soda water,سبرايت,سفن اب,tonic water,tonic,club soda,schweppes,mountain dew,soft drink,fizzy drink,fizzy water,perrier,san pellegrino,مياه غازيه,soda,ginger ale,bitter lemon,شويبس
orangesoda:fanta,fanta orange,orange fanta,orange soda,mirinda,mirinda orange,فانتا,ميرندا,tang,تانج,mirinda mandarin
energydrink:energy drink,red bull,redbull,monster energy,monster energy drink,sting energy,power horse,ريد بول,مشروب طاقه,monster,sting,prime drink,prime hydration,gatorade,powerade,isotonic,celsius,بور هورس,ستينج,pre workout can,c4
butter:butter,salted butter,unsalted butter,زبده,margarine,lurpak,peanut free butter,زبد
labneh:labneh,labna,lebnah,labneh cheese,لبنه
cheddar:cheddar,cheddar cheese,شيدر,جبنه شيدر,gouda,gouda cheese,edam,edam cheese,swiss cheese,emmental,emmental cheese,cheese slice,american cheese,sliced cheese,gruyere,monterey jack,provolone,جبنه جودا,جوده,جودا,جبنه ايدام,flamenk,flemenk,فلمنك,جبنه فلمنك,جبنه شرايح
halloumi:halloumi,haloumi,halloumi cheese,haloumi cheese,حلوم,جبنه حلوم,جبنه حلومي
roumy:roumy,gebna roumy,gebna roumi,gebna romy,gebna rumi,roumy cheese,roumi cheese,rumi cheese,romy cheese,ras cheese,جبنه رومي,جبنه روميه,رومي قديم,جبنه رومي قديمه,parmesan,parmesan cheese,parmigiano,pecorino,manchego,kashkaval,بارميزان,barmesan
wings:chicken wing,wing,buffalo wing,buffalo chicken wing,اجنحه,اجنحه فراخ,جناح فراخ,جوانح,جوانح فراخ,hot wing,bbq wing,وينجز,دبابيس
thigh:chicken thigh,وراك فراخ,ورك فراخ,thigh,chicken leg,boneless thigh,boneless chicken thigh,chicken thigh boneless,ورك,وراك,دبوس فراخ,دبابيس فراخ
tawook:shish tawook,shish tawouk,shish taouk,shish tawuk,tawook,tawouk,chicken tawook,chicken shish tawook,شيش طاووق,شيش طاوق,طاووق,chicken skewer,chicken tikka,tandoori chicken,chicken tandoori,chicken shashlik,chicken kebab,chicken souvlaki,tikka
kebab:kebab,kabab,shish kebab,shish kabab,beef kebab,meat kebab,beef shish kebab,كباب,lamb kebab,mixed grill,مشويات,مشويات مشكله,beef skewer,doner kebab,souvlaki,seekh kebab,كباب حله
lambchops:lamb chop,lamb rib,lamb cutlet,ريش ضاني,ريش مشويه,lamb shank,lamb leg,lamb,lamb rack,rack of lamb,rib,bbq rib,beef rib,short rib,ضاني,ريش,موزه ضاني,lamb shoulder,spare rib
luncheon:luncheon,luncheon meat,beef luncheon,chicken luncheon,mortadella,لانشون,مرتديلا,ham,bologna,لانشون فراخ,لانشون لحمه
salami:salami,beef salami,سلامي,pepperoni,chorizo,بيبروني
sardines:sardine,sardine in oil,سردين
calamari:calamari,calamary,fried calamari,calamari ring,كاليماري,كالاماري,grilled calamari,grilled squid,squid,سبيط,sobeit,octopus
ringa:ringa,renga,smoked herring,herring,رنجه,رينجه,smoked mackerel,رنجه مدخنه
fino:fino,fino bread,aish fino,eish fino,3eish fino,عيش فينو,فينو,hot dog bun,hotdog bun,bread roll,dinner roll
baguette:baguette,french bread,باجيت,ciabatta,garlic bread,bruschetta,عيش بالثوم
bagel:bagel,plain bagel,بيجل,simit,سميط,sesame bagel,pretzel,soft pretzel
couscous:couscous,cous cous,كسكسي,كسكس
quinoa:quinoa,كينوا
cornflakes:corn flake,cornflake,كورن فليكس,cereal,cheerios,honey nut cheerios,frosties,bran flake,special k,rice krispies,كورن فلكس,breakfast cereal
mashed:mashed potato,potato mash,mash potato,بطاطس مهروسه,بطاطس بوريه,potato puree,puree,potato salad,سلطه بطاطس,بوريه
besara:besara,bessara,bissara,bisara,بصاره
okra:okra,bamia,bamya,bamieh,okra stew,باميه,باميا,bamya bel lahma,باميه باللحمه
peas:besela,besella,bisella,bisela,pea stew,peas and carrots,pea and carrot,بسله,بسله بالجزر,pea,green pea,mixed vegetable,خضار سوتيه,بسله خضرا,sauteed vegetable,steamed vegetable
moussaka:moussaka,mousaka,musakka,mesa2a3a,mesaka3a,مسقعه,mosakaa,mesakaa,eggplant parmesan,مسقعه باللحمه,مسقعه باللحمه المفرومه,كوسه بالبشاميل,kosa bechamel,kosa bel bechamel
babaghanoush:baba ghanoush,baba ghanouj,baba ganoush,baba ganouj,baba ghannoug,بابا غنوج,سلطه بابا غنوج,mutabal,moutabal,متبل
chickpeas:chickpea,garbanzo,garbanzo bean,حمص,roasted chickpea,حمص الشام,halabessa,حلبسه,hummus sham
blackbeans:black bean,فاصوليا سوداء,فاصوليا سودا,refried bean,kidney bean,red bean,لوبيا,lobia,lobya,black eyed pea
tunasalad:tuna salad,سلطه تونه,tuna mayo,corn salad,سلطه تونا,nicoise salad,salade nicoise,niçoise salad
caesar:caesar salad,chicken caesar salad,chicken caesar,سلطه سيزر,chicken salad,grilled chicken salad,سلطه فراخ,chicken caeser salad,caeser salad,shrimp caesar salad,سيزر
greeksalad:greek salad,سلطه يوناني,سلطه يونانيه,feta salad,caprese,caprese salad
coleslaw:coleslaw,cole slaw,كول سلو,كولسلو,سلطه كول سلو
cucumber:cucumber,خيار,pickle,pickled cucumber,gherkin,مخلل,خيار مخلل,torshi,طرشي,zucchini,courgette
carrots:carrot,جزر,baby carrot,جزره
lettuce:lettuce,خس,iceberg,romaine,romaine lettuce,kale,arugula,gargeer,جرجير,cabbage,كرنب,bok choy
broccoli:broccoli,brocoli,بروكلي,brussels sprout
spinach:spinach,baby spinach,spinach leave,spinach leaf,سبانخ,chard
mushrooms:mushroom,white mushroom,مشروم
garlic:garlic,garlic clove,توم,ثوم,توم مهروس
lemon:lemon,ليمون,ليمونه,lime,لايم
eggplant:eggplant,aubergine,betengan,betingan,باذنجان,بتنجان,بدنجان,egg plant,fried eggplant,grilled eggplant,بتنجان مقلي,باذنجان مقلي,بدنجان مقلي,بتنجان مشوي,باذنجان مشوي,pickled eggplant
pear:pear,كمثري,كمثره
peach:peach,خوخ,nectarine,peache
pineapple:pineapple,اناناس,pine apple
kiwi:kiwi,kiwi fruit,كيوي
pomegranate:pomegranate,رمان
guava:guava,gawafa,جوافه
figs:fig,تين,dried fig,تين مجفف
blueberries:blueberry,blueberries,توت ازرق,mixed berry,berry,mixed berrie,berrie
raspberries:raspberry,raspberries,blackberry,blackberries,mulberry,توت,توت احمر,mixed berry,berry,mixed berrie,berrie
apricot:apricot,mishmish,meshmesh,مشمش,dried apricot,مشمشيه,mishmishia
plums:plum,برقوق,dried plum
almonds:almond,لوز,almond nut,لوز محمص
cashews:cashew,cashew nut,كاجو
peanuts:peanut,sudani,فول سوداني,سوداني,beer nut
walnuts:walnut,عين جمل,pecan
pistachios:pistachio,pistachio nut,فستق
seeds:lebb,leb,leb soury,sunflower seed,pumpkin seed,لب,لب سوري,لب ابيض,لب سوبر,lib,libb,lebb abyad,لب اسمر,sesame seed,flaxseed,flax seed
fattah:fattah,fatta,fatteh,beef fattah,meat fattah,فته,فته لحمه,فته باللحمه,chicken fattah,chicken fatta,shawarma fattah,فته فراخ,فته شاورما,فته موزه,فته كوارع
pigeon:hamam mahshi,hamam,stuffed pigeon,pigeon,حمام,حمام محشي
vineleaves:stuffed grape leaf,stuffed grape leave,stuffed vine leaf,stuffed vine leave,grape leaf,grape leave,vine leaf,vine leave,wara2 enab,wara2 3enab,wara enab,warak enab,warak 3enab,mahshi wara2 enab,mahshi wara2 3enab,mahshi warak enab,ورق عنب,محشي ورق عنب,dolma,dolmade,dolmas,dolmades,yabraq,يبرق,stuffed leave,mahshi warak,محشي ورق
cabbagerolls:mahshi koromb,mahshi kromb,mahshi koronb,cabbage roll,stuffed cabbage,stuffed cabbage roll,محشي كرنب
spaghetti:spaghetti,spaghetti bolognese,pasta bolognese,spaghetti with meat sauce,macarona bolognese,سباجيتي,سباجتي,spag bol,spaghetti bolognaise,bolognaise,spaghetti napolitana,spaghetti with meatball,spaghetti and meatball,اسباجيتي,اسباجتي,مكرونه بالمفروم,مكرونه باللحمه المفرومه,spageti,spagetti
noodles:noodle,instant noodle,ramen,beef ramen,chicken ramen,shrimp ramen,ramen noodle,chicken noodle,beef noodle,vegetable noodle,indomie,indomie noodle,indomie chicken,indomie vegetable,indomie beef,chicken indomie,vegetable indomie,اندومي,نودلز,rice noodle,glass noodle,udon,udon noodle,chow mein,lo mein,pad thai,soba,pho,vermicelli noodle,egg noodle,singapore noodle,cup noodle,noodle soup,نودل,maggi,maggi noodle,yakisoba
lasagna:lasagna,lasagne,lasagna bolognese,beef lasagna,لازانيا,chicken lasagna,vegetable lasagna,veggie lasagna,لازانيا لحمه,lazania,lazanya
biryani:biryani,chicken biryani,biryani rice,chicken biryani rice,برياني,برياني فراخ,برياني دجاج,beef biryani,meat biryani,lamb biryani,shrimp biryani,fish biryani,vegetable biryani,biriyani,chicken biriyani
stirfry:stir fry,chicken stir fry,chicken vegetable stir fry,chicken and vegetable stir fry,chicken and veggie stir fry,vegetable chicken stir fry,beef stir fry,shrimp stir fry,chicken fajita,fajita,beef fajita,kung pao chicken,sweet and sour chicken,sweet sour chicken,vegetable stir fry,veggie stir fry,orange chicken,general tso chicken,beef and broccoli,chicken and broccoli,cashew chicken,chicken with vegetable,فاهيتا,فاهيتا فراخ,grilled vegetable,roasted vegetable
sushi:sushi,sushi roll,california roll,dynamite roll,سوشي,maki,nigiri,sashimi,salmon nigiri,salmon sashimi,uramaki,temaki,salmon maki,onigiri,spicy tuna roll,salmon roll,rainbow roll,tempura roll,philadelphia roll,dragon roll
hotdog:hot dog,hotdog,هوت دوج,sausage sandwich,sogok sandwich,ساندوتش سجق,سندوتش سجق,corn dog,chili dog
burrito:burrito,beef burrito,bean burrito,beef and bean burrito,بوريتو,enchilada,chimichanga
taco:taco,beef taco,تاكو,nacho taco,تاكوز
quesadilla:quesadilla,chicken quesadilla,chicken cheese quesadilla,كساديا,cheese quesadilla,كاساديا,كاسديا
cheesesandwich:cheese sandwich,grilled cheese sandwich,grilled cheese,toasted cheese sandwich,cheese toast,cheese toastie,toast with cheese,cheese on toast,cheese and toast,ساندوتش جبنه,سندوتش جبنه
strawberryicecream:strawberry ice cream,ايس كريم فراوله,strawberry gelato,strawberry sundae,ايسكريم فراوله
cremecaramel:creme caramel,cream caramel,caramel flan,flan,كريم كراميل,كريم كرامل,creme brulee
waffle:waffle,belgian waffle,وافل,وافل نوتيلا,bubble waffle
muffin:muffin,chocolate chip muffin,chocolate muffin,مافن,cupcake,cup cake,vanilla cupcake,chocolate cupcake,كب كيك,scone
blueberrymuffin:blueberry muffin
redvelvet:red velvet,red velvet cake,ريد فيلفت,ريد فيلفيت,red velvet cupcake
cheesecake:cheesecake,cheese cake,تشيز كيك,key lime pie,lemon tart,lemon pie,lemon meringue pie,custard tart
chocolatecake:chocolate cake,choc cake,chocolate fudge cake,كيك شوكولاته,كيكه شوكولاته,كيك بالشوكولاته,lava cake,molten cake,black forest cake,brownie cake,tiramisu,chocolate tart,chocolate souffle,chocolate eclair,opera cake,chocolate pie,chocolate roll,تيراميسو
omali:om ali,omali,umm ali,om 3ali,oum ali,ام علي,bread pudding
baklava:baklava,baklawa,ba2lawa,بقلاوه,جلاش حلو,sweet goulash,جلاش بالمكسرات
zalabya:zalabya,zalabia,loqmet el qady,lo2met el 2ady,luqaimat,لقمه القاضي,زلابيه,لقيمات,awama,awameh,عوامه,لقمه قاضي,lokma,profiterole,cream puff,balah el sham,بلح الشام,choux
kahk:kahk,ka7k,kahk el eid,كحك,كحك العيد
biscuits:biscuit,digestive biscuit,digestive,tea biscuit,plain biscuit,butter biscuit,بسكويت,بسكوت,cracker,saltine,ritz,rich tea,petit beurre,بسكوت شاي,lotus biscuit,lotus biscoff,biscoff,ulker biscuit,chocolate biscuit,shortbread,rusk,macaroon,بقسماط,bo2somat,bread stick,breadstick,graham cracker
oreo:oreo,oreo cookie,oreo biscuit,اوريو
halawa:halawa,halva,halawa tahini,halawa with pistachio,halawa tehineya,حلاوه,حلاوه طحينيه,حلاوه شعر,nougat,حلاوه سبريد
jam:jam,strawberry jam,مربي,مربي فراوله,marmalade,apricot jam,fig jam,peach jam,jelly jam,مربي تين,مربي مشمش,raspberry jam
tahini:tahini,tehina,tahina,te7ina,tahini sauce,tehina sauce,tahini salad,tehina salad,tahini dip,طحينه,سلطه طحينه,طحينه بيضا
mustard:mustard,yellow mustard,mustard sauce,مسطرده,موستارده,honey mustard,honey mustard sauce,dijon,dijon mustard,مستارده,ماسترد
fruitsalad:fruit salad,fresh fruit salad,mixed fruit salad,mixed fruit,fruit bowl,fruit cup,fruit platter,سلطه فواكه,سلطه فاكهه,فواكه مشكله
applepie:apple pie,apple tart,apple strudel,strudel,apple crumble,crumble,apple crisp,apple cobbler,cherry pie,peach pie,blueberry pie,berry pie,pumpkin pie,pecan pie,فطيره تفاح,ابل باي
mushroomsoup:mushroom soup,cream of mushroom soup,cream of mushroom,creamy mushroom soup,mushroom cream soup,potato soup,cauliflower soup,leek soup,onion cream soup,clam chowder,شوربه مشروم,شوربه عيش الغراب,شوربه كريمه المشروم
mombar:mombar,mumbar,mombar mahshi,ممبار,ممبار محشي
kobeba:kibbeh,kibbe,kibbeh ball,kobeba,kobeiba,kebbeh,كبيبه,كبه
kosa:kosa bel lahma,kosa bil lahma,kosa bi lahma,كوسه باللحمه,kosa,koosa,kousa,كوسه,zucchini stew,kosa stew,kosa bel tamatem,كوسه بالصلصه,طاجن كوسه
qolqas:qolqas,kolkas,kolqas,2ol2as,qulqas,taro,قلقاس,قلقاس اخضر,قلقاس باللحمه
cauliflower:cauliflower,fried cauliflower,roasted cauliflower,battered cauliflower,arnabeet,arnabit,qarnabeet,قرنبيط,قرنبيط مقلي,cauliflower wing,cauliflower bite,cauliflower steak
crepe:crepe,كريب,chicken crepe,crepe chicken,cheese crepe,savory crepe,savoury crepe,كريب فراخ,كريب جبنه,كريب بانيه,كريب لحمه,كريب مشكل
fishchips:fish and chip,fish n chip,fish chip,fish with chip,fish and frie,fish with frie,سمك وبطاطس
dumplings:dumpling,gyoza,wonton,momo,potsticker,pot sticker,dim sum,mandu,bao,chicken dumpling,beef dumpling,shrimp dumpling,pork dumpling,vegetable dumpling,دمبلنج
qatayef:qatayef,katayef,atayef,2atayef,قطايف,qatayef nut,qatayef cream,قطايف بالمكسرات,قطايف بالقشطه
cantaloupe:cantaloupe,cantalope,cantelope,honeydew,honeydew melon,melon,sweet melon,شمام,كنتالوب,كانتلوب
cherries:cherry,cherrie,كرز,cherry fruit
coconut:coconut,جوز هند,جوز الهند,shredded coconut,coconut flake,fresh coconut
pricklypear:prickly pear,cactus pear,cactus fruit,cactus fig,teen shoky,teen shouky,تين شوكي
beetroot:beetroot,beet,بنجر,pickled beetroot,roasted beetroot,red beet
guacamole:guacamole,guac,avocado dip,جواكامولي
maamoul:maamoul,mamoul,ma3moul,date cookie,معمول,ماعمول,maamoul date
smoothiebowl:smoothie bowl,acai bowl,acai,acai smoothie bowl,berry smoothie bowl,pitaya bowl
fruittart:fruit tart,strawberry tart,berry tart,mixed berry tart,fruit tartlet,strawberry pie,تارت فراوله,تارت فواكه
mahshifelfel:mahshi felfel,mahshi felfel a5dar,mahshi felfel a5dar masry,محشي فلفل,محشي فلفل اخضر,فلفل محشي,stuffed pepper,stuffed green pepper,stuffed bell pepper,stuffed green bell pepper
fishfillet:fish fillet,fillet fish,grilled fish fillet,baked fish fillet,fried fish fillet,سمك فيليه,فيليه سمك,tilapia fillet,white fish,cod,haddock,basa,sole,halibut,cod fillet,basa fillet,hake,pollock,baked cod
sauteedmushrooms:sauteed mushroom,cooked mushroom,fried mushroom,grilled mushroom,garlic mushroom,mushroom with garlic,roasted mushroom,مشروم سوتيه,مشروم بالثوم,مشروم مشوي
koftaroz:kofta roz,koftet roz,kofta rice,rice kofta,كفته رز,كفته ارز,كفته الرز,كفته بالصلصه
kawarea:kawarea,kaware3,kaware,kawara,cow trotter,cow foot soup,trotter,كوارع,شوربه كوارع
torly:torly,torley,turly,تورلي,طورلي,ترلي,ratatouille,mixed vegetable stew,vegetable stew,vegetable casserole,خضار مشكل,خضار بالفرن,طاجن خضار
kebdaeskandarani:kebda eskandarani,kebda iskandarani,kebda skandarani,alexandrian liver,كبده اسكندراني,beef liver,kebda baladi,كبده بلدي,fried liver,liver and onion
sabanekh:sabanekh,sabane5,sabanekh bel lahma,سبانخ باللحمه,spinach stew,spinach with meat,سبانخ مطبوخه,سبانخ بالصلصه
mahshikosa:mahshi kosa,mahshi koosa,mahshi kousa,محشي كوسه,كوسه محشيه,stuffed zucchini,stuffed courgette,mahshi betengan,محشي بتنجان,محشي باذنجان,بتنجان محشي,stuffed eggplant,mahshi kosa we betengan
batatesferakh:صينيه بطاطس بالفراخ,صينيه بطاطس بفراخ,بطاطس بالفراخ,فراخ بالبطاطس,صينيه فراخ بالبطاطس,seneyet batates,senyet batates,seneyet batates bel ferakh,senyet batates bel ferakh,batates bel ferakh,ferakh bel batates,chicken and potato tray,chicken potato tray,chicken potato casserole,صينيه بطاطس
gollash:golash,goulash,gollash,gollash bel lahma,golash bel lahma,goulash with meat,جلاش,جلاش باللحمه,جلاش باللحمه المفرومه,borek,burek,بوريك
friedbolti:fried fish,fried bolti,fried tilapia,bolti ma2ly,samak ma2ly,samak makly,سمك مقلي,بلطي مقلي,بلطي
rozmeammar:roz me3ammar,roz meammar,roz moammar,roz muammar,rozz me3ammar,رز معمر,ارز معمر,baked rice
fasoliabeida:fasolia beida,fasolia beda,fasolya beida,white fasolia,white bean,white bean stew,baked bean,butter bean,cannellini bean,فاصوليا بيضاء,فاصوليا بيضا
shakshouka:shakshouka,shakshuka,shakshoka,egg with tomato,egg in tomato sauce,شكشوكه,بيض بالطماطم
rozkhalta:roz bel khalta,roz khalta,roz bil khalta,رز بالخلطه,رز خلطه,ارز بالخلطه,khalta rice,rice with nut and raisin
sayadeya:sayadeya,sayadia,sayadieh,sayadiya,صياديه,رز صياديه
duck:duck,roast duck,roasted duck,whole duck,half duck,duck leg,peking duck,duck breast,goose,بط,بطه,وز,بط محمر,بط مشوي,بطه محمره
-:pop tart,egg tart,tart
-:فلفل اسود,pizza sauce
-:palak paneer,saag paneer
-:foie gras,pate
-:gummy bear,haribo
-:shawerma fattah,فته حمص,mahshi koromb roll,butter cookie,peanut cookie,oreo ice cream,oreo cake,english muffin,sausage muffin,banana muffin,jam cookie
-:taco salad,pickled lemon,pickled carrot,peanut sauce,spinach dip
-:mix juice,fruit cocktail juice,vegetable juice,banana juice,grapefruit juice,tamarind sauce,coconut juice
-:date syrup,oil free,breaded fish,canned fish,fish cake,سمك بانيه
-:egg salad,yogurt salad,cheese salad,سلطه زبادي,shawerma rice,shawerma plate,shrimp burger,alfredo sauce,vegetable curry,veggie curry,curry powder,curry paste,curry sauce,pizza dough,salad dressing,egg mayo,chicken mayo,jelly bean
-:fish steak,tomato juice,chocolate chip,chocolate drink,rice chip,rice crisp,corn bread,baby corn,black pepper,chili pepper,hot pepper,rice water,pine nut
-:custard apple,sugar apple,قشطه فاكهه,doum,دوم,artichoke,خرشوف
-:mokh,brain,مخ,fesha,فشه,kersha,tripe,كرشه,tehal,طحال,lahma mohamara,soy meat
-:gebna bel tamatem,gebna bi tamatem,جبنه بالطماطم,date milk,لبن بالبلح,لبن بالتمر
-:clam,gandofli,جندوفلي,mussel,ملوحه,batarekh,بطارخ
-:piccata,tarb,طرب
-:corned beef
-:rice flour,baking powder,dog food,cat food,pet food,cotton candy,chewing gum,vinegar,apple cider vinegar,pie,parfait,seafood soup,miso soup,شوربه سي فود,pork chop,pork belly,dragon fruit,كاكا,قرع,فجل,celery stick,edamame,chia seed,tempura,pesto,gravy,white sauce,bechamel sauce,cheese sauce,nacho cheese,cheese dip,oyster,caviar,vitamin c,omega 3,fish oil capsule,egg plant parm,cheese cake mix,cake mix,bread crumb,breadcrumb,corn starch,cornstarch,popsicle
-:fish oil,cod liver oil,burger bun,brioche bun,white chocolate,red pepper,yellow pepper,red bell pepper,yellow bell pepper,burger patty,beef patty,حلاوه المولد`

const set = (s: string): Set<string> => new Set(s.split(' '))

/** Words that turn a food into a different dish: "rice soup" is not rice. */
const VETO_WORDS = 'soup shorba shorbet شوربه salad سلطه pizza بيتزا pasta مكرونه macaroni spaghetti pie cake wrap shawarma shawerma شاورما taco burrito noodle stew tagine طاجن casserole sandwich سندوتش burger برجر mayo mayonnaise jelly jam eggplant aubergine besara biryani kabsa كبسه fatta فته fattah pudding pancake waffle croissant cookie biscuit muffin donut feteer فطير hawawshi حواوشي taameya طعميه falafel lasagna bechamel بشاميل sausage sogok سجق kofta كفته hotdog hot-dog butter peanut flour vinegar cracker chip crisp popcorn vanilla smoothie lemonade coffee قهوه latte cappuccino cola pepsi salmon shrimp fish سمك steak wing thigh drumstick mashed water sauce dip dressing seasoning flavoured flavored curry kebab كباب risotto sushi patty bun dough عصير'

/** Ordinary words around food. Never read as a typo of one ("triple" is not "tripe", "ranch" is not "french"). */
const PLAIN_WORDS = new Set('ranch triple double single large medium small extra spicy crispy classic original special deluxe supreme premium style fresh frozen homemade cheesy creamy crunchy smoky smoked grilled baked roasted steamed boiled stuffed topped filled loaded mixed plain simple light heavy regular jumbo giant family party combo order piece slice half whole quarter about around with without from the and some more little bit bite time today yesterday morning night lunch dinner snack meal small table chair water please great good best nice tasty delicious super mega crown royal king queen house chef village street mexican italian indian chinese japanese french turkish syrian lebanese egyptian american napoleon napoli neapolitan texas chicago hawaiian buffalo alfredo lotus caramel vanilla garden market brand organic natural sugar sweet sour salted unsalted salty spiced herb garlic pepper sauce flavour flavor bowl plate glass bottle packet serving portion gram cooked uncooked skinless boneless leftover double triple quinotto nothing something kosher salt swiss flour candy bacon pork melon cherry coconut raisin prune papaya lychee pumpkin celery beetroot beer wine scrambled carry coffer sauna dense shame shape shade share shale creep match grope stink strap scrip script stripe sloppy slope locker stickers sticker stick primer print feature mosque monastery perch liven troll range change better bitter batter battle bottle kettle little settle cashier pinch punch bunch bench launch branch break broad brand board beard heart earth weight height waiter winter summer number member timber lumber finger ginger singer hunger hungry angry power tower lower flower pounder powder slice slide spice space price rise raise roast coast boast stake snake speak steam stead sleep sheep cheap chair church choice cheer cheek check clean clear scream dream grain groan group gravy grave green great greet treat truck track trick thick thin think drink crime cricket ticket pocket packed stove store stone storm story study sticky street strong string spring spirit splash sponge plain place peace police please pleasure measure treasure lesson lemony marsala person season reason poison prison source mouse house horse nurse purse course curse diner prize minister chart liter litre latter letter later spider streak halves crisis creation graph demise stung stripy jerry roomy wrapper wrapping package odd add dont late mine mice pure card chad sing pawn rita deaf lier doer cherrie lama loma lint'.split(' '))

/** These must be typed right: one letter off is often another word. */
const EXACT = new Set('crispy fried cheesy juicy toasted roasted baked grilled water butter better broast fatta fattah fatteh fatty bread bream باميه بانيه triple tripe curly steam'.split(' '))

export const norm = (s: string): string => s.toLowerCase().normalize('NFKD')
  .replace(/[\u064B-\u0655\u0300-\u036f\u0640]/g, '')
  .replace(/ة/g, 'ه').replace(/ى/g, 'ي')
  .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632))

/** English plurals to singular: eggs, potatoes, sandwiches. */
const singular = (w: string): string =>
  w.length > 3 && /[a-z]s$/.test(w) && !/ss$/.test(w) ? w.replace(/(o|ch|sh)es$/, '$1').replace(/s$/, '') : w

/** A word with where it starts and ends in the text. */
interface Word { w: string; b: number; e: number }
export const splitWords = (s: string): Word[] =>
  [...s.matchAll(/[\p{L}\p{N}\p{M}]+/gu)].map((m) => ({ w: singular(norm(m[0])), b: m.index, e: m.index + m[0].length }))

/** One letter added, missing, changed or swapped. */
function oneOff(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false
  let i = 0
  while (i < a.length && a[i] === b[i]) i++
  const x = a.slice(i), y = b.slice(i)
  return x.slice(1) === y.slice(1) || x.slice(1) === y || x === y.slice(1)
    || (x.length > 1 && x[0] === y[1] && x[1] === y[0] && x.slice(2) === y.slice(2))
}

/** Same word, allowing one typo in longer words and Arabic's joined "the", "and", "with". */
export const near = (a: string, b: string): boolean => a === b
  || (a.length > 4 && b.length > 4 && a[0] === b[0] && !EXACT.has(a) && !EXACT.has(b) && oneOff(a, b))
  || (/^(وال|بال|ال|و)/.test(a) && a.length > b.length && b.length > 1
    && [a.replace(/^(وال|بال|ال)/, ''), a.replace(/^و/, '')].includes(b))

interface Phrase { pic: string | null; words: string[] }
const PHRASE_LIST: Phrase[] = PHRASES.split('\n').flatMap((line) => {
  const i = line.indexOf(':')
  const pic = line.slice(0, i)
  return line.slice(i + 1).split(',').map((x) => ({ pic: pic === '-' ? null : pic, words: splitWords(x).map((y) => y.w) }))
}).sort((a, b) => b.words.length - a.words.length)
const VETO = VETO_WORDS.split(' ').map((v) => singular(norm(v)))

/** Every known name by its first word, so a name is found without reading the whole list. Longest first. */
const BY_FIRST = new Map<string, Phrase[]>()
/** Every word of every known name, grouped by length: only words of about the same length can be a typo of it. */
const VOCAB = new Map<number, string[]>()
/** Known names written as one word: "milkshake" = "milk shake", "icecream" = "ice cream". */
const JOINED = new Map<string, Phrase>()
const IN_VOCAB = new Set<string>()
for (const p of PHRASE_LIST) {
  const first = BY_FIRST.get(p.words[0])
  if (first) first.push(p)
  else BY_FIRST.set(p.words[0], [p])
  for (const w of p.words) {
    if (IN_VOCAB.has(w)) continue
    IN_VOCAB.add(w)
    const same = VOCAB.get(w.length)
    if (same) same.push(w)
    else VOCAB.set(w.length, [w])
  }
  const one = p.words.join('')
  if (one.length > 5 && !JOINED.has(one)) JOINED.set(one, p)
}

/** At most `max` letters wrong, missing or extra ("strawbery", "mozarela"). */
function lettersOff(a: string, b: string, max: number): boolean {
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const row = [i]
    for (let j = 1; j <= b.length; j++) row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    if (Math.min(...row) > max) return false
    prev = row
  }
  return prev[b.length] <= max
}

/**
 * How a word sounds, for Egyptian food in Latin letters, where everybody spells differently:
 * "molokheyya", "mloukhia" and "molokhia" are one word. Only for those dishes, never for English words.
 */
const sound = (w: string): string => w.replace(/5/g, 'kh').replace(/7/g, 'h').replace(/[23']/g, '').replace(/[qc]/g, 'k').replace(/z/g, 's').replace(/[aeiouy]/g, '').replace(/(.)\1+/g, '$1').replace(/(.{2})h$/, '$1')
const LOCAL = 'koshary molokhia hawawshi basbousa kunafa shawerma moussaka besara taameya fasolia babaghanoush baklava zalabya karkade pastirma'.split(' ')
const SOUNDS = new Map<string, string[]>()
for (const p of PHRASE_LIST) {
  if (!p.pic || !LOCAL.includes(p.pic) || p.words.length > 1 || !/^[a-z0-9]+$/.test(p.words[0]) || p.words[0] === 'wrap') continue
  const k = sound(p.words[0])
  if (k.length > 2) SOUNDS.set(k, [...(SOUNDS.get(k) ?? []), p.words[0]])
}

const meant = new Map<string, string[]>()
/** The known words a typed word can be: itself first, then a typo of one. A word that is right is never "corrected". */
function meanings(w: string): string[] {
  let out = meant.get(w)
  if (out) return out
  out = IN_VOCAB.has(w) ? [w] : []
  if (/[\u0600-\u06ff]/.test(w)) {
    // "the", "with the", "and" in front; "two of", "many" at the end.
    const bare = [w.replace(/^(وال|بال|ال|لل)/, ''), w.replace(/^[وب]/, '')]
    for (const x of [w, ...bare]) for (const y of [x, x.replace(/(تين|ات|ايه|ايات)$/, 'ه'), x.replace(/(ين|ات|تين)$/, '')]) if (y.length > 1 && y !== w && IN_VOCAB.has(y) && !out.includes(y)) out.push(y)
  }
  if (!out.length && w.length > 3 && !/\d{2}/.test(w) && !PLAIN_WORDS.has(w)) {
    const around = [0, 1, -1].flatMap((d) => VOCAB.get(w.length + d) ?? [])
    if (w.length > 4) out = around.filter((v) => near(w, v))
    if (!out.length && w.length === 4 && !EXACT.has(w)) out = (VOCAB.get(5) ?? []).filter((v) => v[0] === w[0] && v[4] === w[3] && oneOff(w, v)) // "piza", "juce"
    if (!out.length && w.length > 6) out = [...around, ...(VOCAB.get(w.length + 2) ?? []), ...(VOCAB.get(w.length - 2) ?? [])].filter((v) => v.length > 6 && v[0] === w[0] && lettersOff(w, v, 2))
    if (!out.length && w.length > 4 && /^[a-z0-9]+$/.test(w)) out = (SOUNDS.get(sound(w)) ?? []).filter((v) => v[0] === w[0] && lettersOff(w, v, 3)).slice(0, 1)
  }
  if (meant.size > 4000) meant.clear()
  meant.set(w, out)
  return out
}

/** A food phrase found in a list of words: words i..j, text b..e. */
interface Hit { pic: string | null; i: number; j: number; b: number; e: number }

/** Every food phrase in the words, longest first, never overlapping. */
function findFoods(words: Word[]): Hit[] {
  const can = words.map((t) => meanings(t.w))
  const out: Hit[] = []
  for (let i = 0; i < words.length;) {
    let best: Phrase | undefined, len = 0, sure = false
    for (const first of can[i]) {
      for (const p of BY_FIRST.get(first) ?? []) {
        const n = p.words.length
        if (n < len) break // longest first
        if (i + n > words.length || !p.words.every((t, k) => can[i + k].includes(t))) continue
        const exact = p.words.every((t, k) => words[i + k].w === t)
        if (n > len || (exact && !sure)) { best = p; len = n; sure = exact }
      }
    }
    // Two words written as one, or one as two.
    for (let n = Math.min(4, words.length - i); n > len; n--) {
      const p = JOINED.get(words.slice(i, i + n).map((t) => t.w).join(''))
      if (p && (n > 1 || p.words.length > 1)) { best = p; len = n; break }
    }
    if (best) {
      out.push({ pic: best.pic, i, j: i + len, b: words[i].b, e: words[i + len - 1].e })
      i += len
    } else i++
  }
  if (out.length > 1) {
    for (const h of out) {
      if (h.pic !== null) continue
      const name = words.slice(h.i, h.j).map((t) => t.w.replace(/^(بال|ال|ب(?=ال))/, '')).join(' ')
      if (/(sauce|pesto|gravy|guacamole|nacho cheese|cheese dip|dressing)$/.test(name)) h.pic = '~sauce'
      else if (/^(duck|rabbit|tripe|kawarea|mombar|seafood|بط|بطه|ارانب|ارنب|كوارع|ممبار|كرشه)$/.test(name)) h.pic = '~meat'
    }
    if (out.every((h) => h.pic === null || h.pic[0] === '~')) for (const h of out) h.pic = null
  }
  return out
}

/** Words that may follow a food without changing what it is. Anything else after it means "not sure". */
const AFTER = new Set('cooked grilled roasted roast baked boiled fried scrambled raw fresh frozen large medium small light low full fat cream zero sugar free plain batch breast piece slice portion cup can pack packet bag box loaf plate bowl glass spray cooking lactose lobe cube fillet khadra organic diet homemade healthy high protein skimmed whole wheat brown white baladi please today yesterday again too each only extra more about spicy hot jumbo regular single double triple special meal combo order و كبير كبيره صغير صغيره وسط حار سبايسي دبل تربل مشويه مشوي مسلوق مسلوقه محمره محمر مقلي مقليه بلدي بسمتي بيضا بيضاء ابيض طازه طازج بالزيت كامل الدسم خالي خضرا خضراء جم جرام طبق رغيف'.split(' ').map((w) => singular(norm(w))))
/** For these, an unknown word in front matters too: oat milk, ginger tea, celery juice. */
const FRONT = new Set(['juice', 'milk', 'tea', 'blacktea', 'coffee', 'water'])
const FRONT_OK = new Set('ml g glass bottle natural pure squeezed freshly litre liter lamar juhayna almarai beyti labanita dina farm cow skimmed skim full fat cream half low light fresh cold hot warm zero fruit mixed mix of cup a an the i had with and my small big large'.split(' '))
const NUMBERS = new Set('a an one two three four five six seven eight nine ten half quarter couple واحد واحده اتنين تلاته تلات اربعه اربع خمسه خمس نص ربع'.split(' '))
/** After another food these are a different dish ("chicken mayo", "tuna pasta"), so the pair has no sure picture. */
const MIXED = new Set(['ketchup', 'bbq', 'mayo', 'ghee', 'oil', 'honey', 'salad', 'pasta', 'water', 'chocolate', 'soysauce', 'burgersauce', 'toum',
  'butter', 'jam', 'tahini', 'mustard', 'lemon', 'garlic', 'cucumber', 'carrots', 'lettuce', 'guacamole', 'coconut', 'beetroot', 'cauliflower', 'broccoli', 'spinach', 'mushrooms', 'eggplant', 'pear', 'peach', 'pineapple', 'kiwi', 'pomegranate', 'guava', 'figs', 'blueberries', 'raspberries', 'apricot', 'plums', 'almonds', 'cashews', 'peanuts', 'walnuts', 'pistachios', 'seeds', 'chickpeas', 'blackbeans', 'quinoa', 'couscous', 'peas', 'cheddar', 'halloumi', 'roumy', 'labneh', 'cheesesandwich', 'biscuits', 'chocolatemilk'])
/** A main dish named with something else ("steak and rice") has no one sure picture. */
const MAIN = new Set(['curry', 'alfredo', 'clubsandwich', 'kofta', 'salmon', 'steak', 'sausage', 'fesikh', 'kabsa', 'halfchicken', 'friedchicken', 'bechamel', 'fattah', 'okra', 'pigeon', 'vineleaves', 'cabbagerolls',
  'moussaka', 'tawook', 'kebab', 'lambchops', 'wings', 'thigh', 'sardines', 'calamari', 'ringa', 'spaghetti', 'noodles', 'lasagna', 'biryani', 'stirfry', 'sushi', 'hotdog', 'burrito', 'taco', 'quesadilla',
  'tunasalad', 'caesar', 'greeksalad', 'orangesoda', 'energydrink'])

/** Restaurants: the name says where it is from, not what it is ("mcdonalds fries", "fried chicken from kfc"). */
const PLACES = "mcdonald's,mcdonalds,macdonalds,mac donalds,burger king,kfc,pizza hut,domino's,dominos,papa john's,papa johns,hardee's,hardees,popeyes,five guys,shake shack,taco bell,subway,starbucks,costa,dunkin donuts,dunkin,krispy kreme,cinnabon,buffalo burger,cook door,mo'men,ماكدونالدز,ماك,كنتاكي,بيتزا هت,برجر كينج,برجر كنج,هارديز,مؤمن,ستاربكس"
  .split(',').map((x) => splitWords(x).map((y) => y.w)).sort((a, b) => b.length - a.length)
const FROM = new Set(['from', 'at', 'من'])

/** The words that say what the food is: without the restaurant, as long as a food is left. */
function foodWords(all0: Word[]): Word[] {
  const words = all0.filter((t, i) => !(t.w === 'meat' && all0[i + 1]?.w === 'only'))
  const cut = words.findIndex((t, i) => {
    if (!i || !FROM.has(t.w)) return false
    const food = findFoods(words.slice(0, i)).at(-1)
    return !!food && !(FRONT.has(food.pic!) && findFoods(words.slice(i)).length) // "milk from almonds" is what it is made of
  })
  const all = cut > 0 ? words.slice(0, cut) : words
  const out: Word[] = []
  for (let i = 0; i < all.length;) {
    const place = PLACES.find((p) => i + p.length <= all.length && p.every((t, k) => near(all[i + k].w, t)))
    if (place) i += place.length
    else out.push(all[i++])
  }
  return out.length < all.length && findFoods(out).length ? out : all
}

/**
 * Dishes that stay what they are whatever else is in the name: "napoleon pizza", "pizza pepperoni", "triple ranch
 * cheeseburger", "waffle lotus". Unknown words are a topping, a size or a style, unless they are in CHANGES.
 */
const FILLED = set('burger sandwich pizza hotdog taco burrito quesadilla sushi shawerma beefshawerma hawawshi feteer')
const SWEET = set('donut croissant waffle pancakes cheesecake brownie cookies')
const PLAIN = set('koshary foul taameya noodles latte icedcoffee wings steak friedchicken strips fries')
/** What goes in or on them, so it is part of the dish and not a second food. */
const IN_FILLED = set('duck kebdaeskandarani fishfillet friedbolti sauteedmushrooms guacamole ~sauce ~meat lambchops lentil onionrings chicken halfchicken friedchicken strips sandwich beef mince kofta steak sausage turkey luncheon salami pastirma tuna salmon shrimp calamari fish liver blackbeans chickpeas quinoa taameya eggs cheese creamcheese mozzarella cheddar halloumi roumy mushrooms onion tomato pepper cucumbertomato lettuce spinach corn eggplant garlic pineapple avocado ketchup bbq mayo mustard burgersauce toum tahini butter honey')
const IN_SWEET = set('cherries coconut redvelvet chocolate spread oreo honey banana strawberries blueberries raspberries apple mango nuts almonds pistachios walnuts peanuts cashews peanutbutter jam oats lemon cheese creamcheese butter figs dates')
/** Eaten next to it: "burger and fries" is still the burger. */
const SIDES = set('fries potato sweetfries coleslaw cola soda orangesoda water juice icedtea lemonwater')
/** Known foods without a picture that are only a topping here. */
const TOPPINGS = /^(seafood|lamb|crab|chocolate chip|white chocolate|(red|green|spring) onion|(red|yellow|black|hot|chili|red bell|yellow bell) pepper|mozzarella stick|smoked salmon|zucchini|artichoke|kiri|sun dried tomato)s?$/
/** With one of these it is another food, or only a part of it: "burger bun", "pizza sauce", "pizza flavoured chips". */
const CHANGES = set('soup salad sauce bun dough patty crust base mix powder seasoning syrup flavour flavor flavoured flavored chip crisp cracker popcorn wrap pasta macaroni rice stew casserole pie cake pudding roll bowl crepe shake milkshake smoothie cream sandwich bread toast muffin dip dressing شوربه سلطه صوص بطعم طعم عجينه عيش كريب مكرونه رز ساندوتش سندوتش')
const BREAD = set('burger sandwich hotdog shawerma beefshawerma hawawshi')
/** Burgers that are not beef or chicken. Fish and veggie ones have a picture, the last kind has none. */
const VEGGIE = set('lentil veggie vegetable vegan vegetarian plant lentil bean falafel نباتي خضار blackbeans chickpeas quinoa taameya')
const FISH = set('fish fishfillet friedbolti سمك')
const OTHER_PATTY = set('shrimp salmon tuna calamari جمبري')
const BIRD = set('chicken halfchicken friedchicken strips sandwich')
const AND = set('and و')

/** A general word for a kind of food: what it is made of decides which picture of that kind it gets. */
const KIND_WORDS: Record<string, string> = Object.fromEntries([
  ['sandwich', 'sandwich panini toastie sub ساندوتش سندوتش'], ['wrap', 'wrap'], ['shake', 'milkshake shake'], ['juice', 'juice عصير smoothie nectar'],
  ['soup', 'soup شوربه'], ['cake', 'cake كيك كيكه'], ['salad', 'salad سلطه salata'],
].flatMap(([k, ws]) => ws.split(' ').map((w) => [singular(norm(w)), k])))
const MEATS = set('duck kebdaeskandarani fishfillet friedbolti sauteedmushrooms koftaroz chicken halfchicken friedchicken strips thigh wings beef mince kofta steak sausage turkey luncheon salami pastirma liver shrimp calamari salmon fish tuna lambchops kebab tawook eggs boiled ~meat')
const CHEESES = set('cheese creamcheese mozzarella cheddar halloumi roumy cottage labneh')
const VEG = set('sauteedmushrooms cauliflower beetroot mushrooms onion tomato pepper cucumber cucumbertomato lettuce spinach corn eggplant garlic carrots broccoli peas potato fasolia chickpeas blackbeans avocado okra salad')
const SAUCES = set('guacamole ketchup bbq mayo mustard burgersauce toum tahini soysauce honey butter oil ghee lemon ~sauce')
const SWEETS = set('cherries cantaloupe coconut chocolate spread oreo honey banana strawberries blueberries raspberries apple mango nuts almonds pistachios walnuts peanuts cashews peanutbutter jam oats dates figs peach pineapple kiwi pomegranate apricot cookies brownie granola lemon orange coffee bar seeds')
const all = (...sets: Set<string>[]): Set<string> => new Set(sets.flatMap((x) => [...x]))

/** A dish that stays itself with these in it: "molokhia with chicken", "strawberry yogurt", "cheese omelette". */
const HOLDS: [Set<string>, Set<string>][] = [
  [set('mahshifelfel mahshikosa koftaroz kawarea torly sabanekh batatesferakh gollash rozmeammar fasoliabeida shakshouka rozkhalta sayadeya kosa qolqas kobeba mombar crepe fattah kabsa biryani lasagna bechamel alfredo spaghetti curry stirfry noodles pasta molokhia okra peas moussaka fasolia mahshi cabbagerolls vineleaves caesar greeksalad tunasalad tacobowl katsu koshary lentil chickensoup'), all(MEATS, CHEESES, VEG, SAUCES, set('rice vermicelli brownrice pasta'))],
  [set('foul taameya hummus babaghanoush besara'), all(SAUCES, VEG, set('eggs boiled cheese'))],
  [set('chocolate'), set('nuts almonds pistachios walnuts peanuts cashews oreo peanutbutter')],
  [set('eggs scrambled'), all(CHEESES, VEG, SAUCES, set('toast baladi pastirma sausage luncheon turkey salami'))],
  [set('yogurt oats granola cornflakes ricepudding kunafa basbousa baklava icedcoffee latte hotchocolate bar whey cookies brownie jelly'), all(SWEETS, set('milk creamcheese cheese butter'))],
  [set('juice mangojuice guavajuice applejuice strawberryjuice watermelonjuice avocadojuice lemonmint karkade lemonwater'), all(SWEETS, VEG, set('milk'))],
  [set('icecream vanillaicecream strawberryicecream'), all(SWEETS, set('chocolatecake redvelvet cheesecake waffle creamcheese cheese'))],
  [set('mozzarella cheddar halloumi roumy cottage creamcheese labneh'), set('cheese')],
  [set('wafer'), set('bar chocolate')],
  [set('orangesoda soda energydrink'), SWEETS],
  [set('chips popcorn puffs'), all(CHEESES, SAUCES, set('pizza burger salt'))],
  [set('fries potato mashed'), all(CHEESES, SAUCES)],
  [set('toast'), all(CHEESES, set([...SWEETS].filter((x) => !/^(coffee|bar|orange)$/.test(x)).join(' ')), SAUCES, set('avocado eggs scrambled boiled'))],
]
/** With one of these beside it, it is still the main dish: "steak and rice", "chicken broccoli". */
const BESIDE = all(VEG, SAUCES, set('rice brownrice vermicelli fries sweetpotato mashed salad baladi toast coleslaw quinoa couscous eggs boiled'))
const MAINS = set('duck kebdaeskandarani fishfillet friedbolti steak chicken halfchicken friedchicken strips thigh wings beef kofta kebab tawook lambchops salmon fish shrimp tuna liver sausage calamari turkey')

interface Found { pic: string | null; hit: Hit; part: Hit[] }

/** Kind + what it is made of: "strawberry milkshake", "عصير مانجو", "egg sandwich", "chicken salad". */
function kindOf(words: Word[], hits: Hit[]): Found | undefined {
  let kind = '', at = -1
  for (let i = words.length - 1; i >= 0 && !kind; i--) {
    const k = Object.hasOwn(KIND_WORDS, words[i].w) ? KIND_WORDS[words[i].w] : ''
    // Inside a longer known name ("orange juice", "club sandwich") the name already says it all.
    if (k && !hits.some((h) => h.j - h.i > 1 && i >= h.i && i < h.j && !(h.j - h.i === 2 && k === 'shake' && h.pic === 'vanillashake' && words[h.i].w === 'milk'))) { kind = k; at = i }
  }
  if (!kind) {
    const shake = hits.find((h) => h.pic === 'vanillashake' && h.j - h.i === 2 && /^(milk|ميلك)$/.test(words[h.i].w))
    if (!shake) return undefined
    kind = 'shake'; at = shake.i
  }
  const own = hits.find((h) => at >= h.i && at < h.j)
  const near = hits.filter((h) => h !== own && !words.slice(Math.min(h.j, at), Math.max(h.i, at)).some((t) => AND.has(t.w) && kind !== 'sandwich' && kind !== 'juice'))
  const side = kind === 'sandwich' || kind === 'wrap' ? near.filter((h) => SIDES.has(h.pic!) && h.i > at) : []
  const part = near.filter((h) => !side.includes(h))
  const has = (x: string): boolean => part.some((h) => h.pic !== null && set(x).has(h.pic))
  const word = (x: RegExp): boolean => words.some((t) => x.test(t.w))
  const hit = own ?? { pic: null, i: at, j: at + 1, b: words[at].b, e: words[at].e }
  const is = (pic: string | null): Found => ({ pic, hit, part })
  const unknown = words.some((t, i) => i !== at && !hits.some((h) => i >= h.i && i < h.j) && !PLAIN_WORDS.has(t.w) && !AFTER.has(t.w) && !FRONT_OK.has(t.w) && !NUMBERS.has(t.w) && !/^\d/.test(t.w))
  const alone = part.length === 0
  if (kind === 'sandwich') {
    const bread = part.find((h) => BREAD.has(h.pic!) || h.pic === 'burrito' || h.pic === 'clubsandwich' || h.pic === 'fishburger' || h.pic === 'veggieburger')
    if (bread) return undefined
    if (has('chicken halfchicken friedchicken strips thigh tawook')) return is('sandwich')
    if (has('tuna tunasalad')) return is('tunasandwich')
    if (has('eggs boiled scrambled eggwhite')) return is('eggsandwich')
    if (has('turkey luncheon salami pastirma')) return is('turkeysandwich')
    if (has('sausage')) return is('hotdog')
    if (has('steak beef kebab')) return is('beefshawerma')
    if (has('fish fishfillet friedbolti')) return is('fishburger')
    const filling = part.find((h) => set('foul taameya liver kebdaeskandarani kofta shrimp').has(h.pic!))
    if (filling) return is(filling.pic)
    if (part.some((h) => CHEESES.has(h.pic!)) && !part.some((h) => SWEETS.has(h.pic!))) return is('cheesesandwich')
    return is(alone ? 'sandwich' : null)
  }
  if (kind === 'wrap') return has('burger pizza burrito') ? undefined : is(has('beef steak kofta kebab mince lambchops beefshawerma') ? 'beefshawerma' : has('fish shrimp salmon') ? null : 'shawerma')
  if (kind === 'shake') {
    if (has('strawberries raspberries blueberries')) return is('strawberryshake')
    if (has('chocolate spread oreo brownie cookies chocolatecake bar') || word(/^(mocha|موكا)$/)) return is('shake')
    if (has('avocado')) return is('avocadojuice')
    if (word(/^(vanilla|فانيليا)$/)) return is('vanillashake')
    return is(word(/^(protein|بروتين)$/) || has('whey') ? 'shake' : own?.pic ?? 'vanillashake')
  }
  if (kind === 'juice') {
    const thick = word(/^smoothie$/)
    if (thick && has('strawberries raspberries blueberries')) return is('strawberryshake')
    const made: [string, string][] = [['strawberries', 'strawberryjuice'], ['mango', 'mangojuice'], ['guava', 'guavajuice'], ['watermelon', 'watermelonjuice'], ['avocado', 'avocadojuice'],
      ['cherries beetroot pomegranate grapes blueberries raspberries plums', 'karkade'], ['apple pear', 'applejuice'], ['kiwi cucumber lettuce spinach', 'lemonmint'], ['orange peach apricot carrots pineapple cantaloupe', 'juice'], ['lemon lemonwater', 'lemonwater'], ['banana coconut', 'vanillashake']]
    if (thick && has('chocolate spread peanutbutter oreo')) return is('shake')
    if (part.some((h) => h.pic === null)) return is(null)
    for (const [from, pic] of made) if (has(from)) return is(pic)
    return thick ? is(alone && !unknown ? 'strawberryshake' : null) : undefined
  }
  if (kind === 'soup') return is(has('lentil') ? 'lentil' : has('noodles') && !has('chicken') ? 'noodles' : has('chicken noodles thigh halfchicken shawerma') ? 'chickensoup' : alone && !unknown && own?.pic ? 'chickensoup' : null)
  if (kind === 'cake') {
    if (has('fish shrimp crab potato carrots') || part.some((h) => h.pic === null)) return is(null)
    if (has('chocolate brownie oreo spread')) return is('chocolatecake')
    if (has('cheese creamcheese')) return is('cheesecake')
    return is(alone && unknown ? null : 'poundcake')
  }
  // salad
  if (part.some((h) => h.pic === null && !TOPPINGS.test(words.slice(h.i, h.j).map((t) => t.w).join(' '))) || has('pasta rice eggs yogurt banana apple orange mango strawberries shrimp salmon taco burger pizza koshary cheese steak beef')) return has('cheese') && !has('pasta rice eggs yogurt') && part.length > 1 ? is('greeksalad') : is(null)
  return is(has('tuna') ? 'tunasalad' : has('chicken strips shawerma friedchicken') ? 'caesar' : has('tahini') ? 'tahini' : has('potato mashed') ? 'mashed' : 'salad')
}

/** A dish that holds its extras, or a main dish with something beside it. */
function holderOf(words: Word[], hits: Hit[]): Found | undefined {
  if (hits.length < 2 || hits.some((h) => h.pic === null) || hits.every((h) => h.pic === hits[0].pic) || vetoed(words, hits)) return undefined
  // A stewed or baked dish first, then the last one named in English.
  for (const [dishes, extras] of HOLDS) {
    const hit = hits.find((h) => dishes.has(h.pic!) && h.pic !== 'pasta') ?? hits.find((h) => dishes.has(h.pic!))
    if (!hit) continue
    const part = hits.filter((h) => h !== hit)
    if (!part.every((h) => h.pic === hit.pic || extras.has(h.pic!))) continue
    if (hit.pic === 'pasta' && words.some((t) => /^(white|creamy?|وايت|ابيض|بالكريمه)$/.test(t.w))) return { pic: 'alfredo', hit, part }
    if (hit.pic === 'toast' && part.length === 1 && CHEESES.has(part[0].pic!)) return { pic: 'cheesesandwich', hit, part }
    if (/^(vanilla)?icecream$/.test(hit.pic!)) return { pic: part.some((h) => h.pic === 'strawberries') ? 'strawberryicecream' : part.some((h) => /^(chocolate|spread|brownie|coffee)/.test(h.pic!)) ? 'icecream' : 'vanillaicecream', hit, part }
    return { pic: hit.pic, hit, part: part.filter((h) => !/^(toast|baladi|.*rice|vermicelli)$/.test(h.pic!) && !(hit.pic === 'foul' && /^(eggs|boiled|cheese)$/.test(h.pic!))) }
  }
  const mains = hits.filter((h) => MAINS.has(h.pic!))
  if (!mains.length || !hits.every((h) => MAINS.has(h.pic!) || BESIDE.has(h.pic!))) return undefined
  const hit = mains[0]
  const pair = mains.map((h) => h.pic)
  if (mains.some((h) => h.pic !== hit.pic) && !(pair.length === 2 && pair.includes('kebab') && pair.includes('kofta'))) return undefined
  if ((hit.pic === 'chicken' || hit.pic === 'halfchicken') && hits.some((h) => h.pic === 'rice')) return { pic: 'chickenrice', hit, part: [] }
  return { pic: hit.pic, hit, part: [] }
}

/** The one dish a name is about. null = it is one, but we have no picture of that kind. undefined = not such a name. */
function dishIn(words: Word[], found: Hit[]): Found | undefined {
  // The crepe picture has chicken and cheese in it, so a sweet one gets the plain folded one.
  const crepe = found.find((h) => h.pic === 'crepe')
  if (crepe) return { pic: found.some((h) => SWEETS.has(h.pic!)) ? 'tortilla' : 'crepe', hit: crepe, part: found.filter((h) => h !== crepe) }
  const general = (h: Hit): boolean => h.pic === 'sandwich' && h.j - h.i === 1 && KIND_WORDS[words[h.i].w] === 'sandwich'
  const hits = found.some((h) => BREAD.has(h.pic!) && !general(h)) ? found.filter((h) => !general(h)) : found
  const dishes = hits.filter((h) => h.pic && (FILLED.has(h.pic) || SWEET.has(h.pic) || PLAIN.has(h.pic)))
  const hit = dishes.findLast((h) => h.pic === 'burger' || h.pic === 'pizza') ?? dishes.findLast((h) => FILLED.has(h.pic!)) ?? dishes.at(-1)
  if (!hit) return undefined
  const pic = hit.pic!
  const inside = FILLED.has(pic) ? IN_FILLED : SWEET.has(pic) ? IN_SWEET : null
  const fits = (h: Hit): boolean => h.pic === pic
    || (h.pic === null ? !!inside && TOPPINGS.test(words.slice(h.i, h.j).map((t) => t.w).join(' ')) : !!inside?.has(h.pic) || (FILLED.has(pic) && SIDES.has(h.pic)))
  if (!hits.every(fits)) return undefined
  const loose = words.filter((_, i) => !hits.some((h) => i >= h.i && i < h.j))
  if (loose.some((t) => (CHANGES.has(t.w) || (OTHER_DISH.has(t.w) && !IN_VOCAB.has(t.w))) && !(BREAD.has(pic) && /^(sandwich|سا?ندوتش)$/.test(t.w)))) return undefined
  const as = (x: string | null): Found => ({ pic: x, hit, part: PLAIN.has(pic) ? [] : found.filter((h) => h !== hit && h.pic !== pic && !SIDES.has(h.pic!)) })
  if (pic === 'burger') {
    const patty = (kinds: Set<string>): boolean => loose.some((t) => kinds.has(t.w)) || hits.some((h) => kinds.has(h.pic!))
    if (patty(OTHER_PATTY)) return as(null)
    if (patty(FISH)) return as('fishburger')
    if (patty(VEGGIE)) return as('veggieburger')
    const together = (h: Hit): boolean => !words.slice(Math.min(h.j, hit.j), Math.max(h.i, hit.i)).some((t) => AND.has(t.w) || /^\d/.test(t.w))
    if (hits.some((h) => BIRD.has(h.pic!) && together(h))) return as('sandwich')
  }
  if (pic === 'latte' && loose.some((t) => /^(iced?|cold|ايس|مثلج)$/.test(t.w))) return as('icedcoffee')
  return as(pic)
}

/** In front of another food these make it a different one ("banana milk", "oat bread", "fish burger")... */
const FLAVOUR = new Set(['banana', 'apple', 'orange', 'oats', 'coffee', 'cola', 'fish', 'shrimp', 'strawberries', 'watermelon', 'grapes', 'nuts', 'peanutbutter',
  'pear', 'peach', 'kiwi', 'pomegranate', 'guava', 'figs', 'blueberries', 'raspberries', 'apricot', 'plums', 'almonds', 'cashews', 'peanuts', 'walnuts', 'pistachios', 'carrots', 'chickpeas', 'quinoa'])
/** ...except here, where they are only its flavour ("banana yogurt"). */
const FLAVOURED = new Set(['yogurt', 'shake', 'bar', 'whey', 'granola', 'oats', 'jelly', 'icedtea', 'energydrink', 'kunafa', 'baklava', 'halawa', 'basbousa', 'croissant', 'kahk', 'waffle', 'pancakes'])
/** Named after one of these, a fruit or a spread is only its topping ("kunafa mango", "waffle nutella"). */
const DESSERT = new Set(['kunafa', 'baklava', 'basbousa', 'croissant', 'waffle', 'pancakes', 'zalabya'])
const TOPPING = new Set([...FLAVOUR, 'cherries', 'coconut', 'mango', 'spread', 'chocolate', 'honey'])

/** Behind a food these make it another dish or only a part of it. Any other unknown word is a style or a brand. */
const OTHER_DISH = new Set('krispie crumb stick starch stock broth powder peel zest curd tart strudel crumble cobbler brittle fondue bisque tempura bacon creamer cider vinegar lassi syrup extract essence concentrate paste puree gratin bone feet gizzard tail tongue heart brain roe tartare ceviche candy gummy mousse custard trifle sorbet parfait fritter dumpling samosa pudding pie cake soup stew spray leave leaf seed bun crust ball loaf bar drink substitute free food jelly jam oil salt shell casserole fajita filling flavour flavor flavoured flavored essence سوداني شوكي اسود معمر بدقيق شوربه طاجن'.split(' ').map((w) => singular(norm(w))))
for (const w of AFTER) OTHER_DISH.delete(w)

/** Loose things that only go with a food. A name ending in one is not sure to be about it ("chicken mayo"). */
const ONLY_WITH = set('ketchup bbq mayo mustard burgersauce toum soysauce oil ghee butter milk tea blacktea coffee water juice lettuce lemon garlic onion')
/**
 * The word that says what it is: the last one in English ("honey walnut shrimp", "blueberry bagel"), the first one in
 * Arabic, also in Latin letters ("فراخ بالمشروم", "kosa bel lahma"). What stands on its other side only describes it.
 */
function headOf(name: string, words: Word[], hits: Hit[]): string | null {
  const first = /[\u0600-\u06ff]/.test(name) || words.some((t) => /^(bel|bil|bi|bl)$/.test(t.w))
  const head = first ? hits[0] : hits[hits.length - 1]
  if (!head?.pic || head.pic[0] === '~' || (ONLY_WITH.has(head.pic) && words.length > 1)) return null
  const beyond = first ? words.slice(0, head.i) : words.slice(head.j)
  return beyond.some((t) => OTHER_DISH.has(t.w) || veto(t.w)) ? null : head.pic
}

/** True when a word before or after the food makes it unsure what it is. */
function unsure(words: Word[], hits: Hit[]): boolean {
  if (!hits.length) return false
  for (let i = hits[hits.length - 1].j; i < words.length; i++) if (OTHER_DISH.has(words[i].w)) return true
  const first = hits[0]
  if (first.pic === 'juice' && first.j - first.i > 1) return false // a named one: "lychee orange juice"
  return first.pic !== null && FRONT.has(first.pic)
    && words.slice(0, first.i).some((t) => !/^\d/.test(t.w) && !FRONT_OK.has(t.w) && !NUMBERS.has(t.w) && !PLAIN_WORDS.has(t.w))
}
const isVeto = new Map<string, boolean>()
/** A word that is no known food but turns one into another dish. */
function veto(w: string): boolean {
  let v = isVeto.get(w)
  if (v === undefined) {
    v = VETO.includes(w) || (!PLAIN_WORDS.has(w) && VETO.some((x) => near(w, x)))
    if (isVeto.size > 4000) isVeto.clear()
    isVeto.set(w, v)
  }
  return v
}
/** Sold in flavours: "indomie chicken flavour", "pizza flavoured chips". */
const IN_FLAVOURS = set('noodles chips popcorn puffs yogurt shake vanillashake strawberryshake bar whey icecream vanillaicecream granola cookies wafer biscuits icedtea energydrink')
const vetoed = (all: Word[], hits: Hit[]): boolean => {
  const sold = hits.some((h) => IN_FLAVOURS.has(h.pic!))
  return unsure(all.map((t) => (sold && /^flavou?r(ed)?$/.test(t.w) ? { ...t, w: 'style' } : t)), hits)
    || all.some((t, i) => !hits.some((h) => i >= h.i && i < h.j) && !(sold && /^flavou?r(ed)?$/.test(t.w)) && veto(t.w))
}

/** The whole name read as one food. undefined = the plain rules below decide. */
function understand(words: Word[], hits: Hit[]): Found | undefined {
  if (!hits.length) return undefined
  const roll = words.findIndex((t) => t.w === 'roll')
  const sea = hits.filter((h) => /^(shrimp|salmon|tuna|calamari|avocado)$/.test(h.pic ?? ''))
  if (roll > 0 && sea.length && !hits.some((h) => roll >= h.i && roll < h.j)) return { pic: 'sushi', hit: sea[sea.length - 1], part: sea.slice(0, -1) }
  // "chicken avocado salad": the avocado salad is one known name, the chicken still decides.
  const greens = hits.find((h) => h.pic === 'salad' && h.j - h.i > 1)
  if (greens && hits.some((h) => h.i < greens.i && /^(chicken|strips|friedchicken)$/.test(h.pic ?? ''))) return { pic: 'caesar', hit: greens, part: hits.filter((h) => h.i < greens.i) }
  return kindOf(words, hits) ?? dishIn(words, hits) ?? holderOf(words, hits)
}

const MILKY = new Set(['milk', 'cream', 'creamer', 'laban', 'لبن', 'حليب', 'بلبن'])

function byRules(name0: string): string | null {
  const name = name0.replace(/\b(cookies (and|&|n) cream|sour cream (and|&|n) onion) (?=\p{L})/giu, '') // only a flavour
  const s = name.replace(/[+&]/g, ' and ')
  const full = foodWords(splitWords(s))
  const all = findFoods(full)
  const combo = all.find((h) => h.pic === 'chickenrice' || h.pic === 'vermicelli')
  if (combo && !vetoed(full, all)) return combo.pic
  // The food itself comes first: "Chicken, grilled", "Tuna in oil", "Yogurt with honey", "Eggs (large)".
  let words = foodWords(splitWords(s.split(/,|،|\(|\bwith\b|\bin\b/i)[0]))
  if (!words.length) words = full
  if (all.length === 1 && all[0].pic && all[0].i < words.length && all[0].j > words.length) return all[0].pic // "lemon with mint"
  const start = findFoods(words)
  if (start.length === 1 && /^(rice|brownrice|fries|mashed)$/.test(start[0].pic ?? '') && /\bwith\b/i.test(s)) {
    const whole = holderOf(full, all)
    if (whole) return whole.pic
  }
  if (words.length && words.every((t) => t.w === 'breakfast' || t.w === 'فطار')) return 'breakfast'
  let hits = findFoods(words)
  const dish = understand(words, hits)
  if (dish) return dish.pic
  if (!hits.length || vetoed(words, hits)) return null
  hits = hits.filter((h) => h.pic?.[0] !== '~')
  // A known food we have no picture of is in the name ("kosa bel lahma"): never show only the other half.
  if (hits.some((h) => h.pic === null)) return null
  // English puts the food last ("honey chicken"), Arabic first ("فراخ بالعسل").
  let hit = /[\u0600-\u06ff]/.test(name) ? hits[0] : hits[hits.length - 1]
  if (hits.length === 2 && DESSERT.has(hits[0].pic!) && TOPPING.has(hits[1].pic!)) hit = hits[0]
  if (hit.pic && MIXED.has(hit.pic) && hits.some((h) => h.pic !== hit.pic)) return null
  if (hit.pic && !FLAVOURED.has(hit.pic) && hits.some((h) => h.pic !== hit.pic && h.pic && FLAVOUR.has(h.pic))) return null
  if (hit.pic && hits.some((h) => h.pic !== hit.pic && h.pic && MAIN.has(h.pic))) return null
  // The coffee picture is a small black one.
  if (hit.pic === 'coffee' && full.some((t) => MILKY.has(t.w))) return 'latte'
  if (hit.pic === 'eggwhite' && hits.some((h) => h.pic === 'eggs')) return 'eggs'
  if (hit.pic === 'eggs' && full.some((t) => t.w === 'scrambled')) return 'scrambled'
  return hit.pic === 'eggs' && full.some((t) => t.w === 'boiled' || t.w === 'مسلوق') ? 'boiled' : hit.pic
}

/** A name's picture: the rules for known shapes of names first, then the word that says what it is. */
function lookUp(name: string): string | null {
  const words = foodWords(splitWords(name.split(/,|،|\(|\bwith\b|\bin\b|\bfrom\b/i)[0])), hits = findFoods(words)
  const pic = byRules(name) ?? (understand(words, hits) ? null : headOf(name, words, hits))
  if (pic === 'latte' && words.some((t) => /^(iced|ايس|مثلج)$/.test(t.w))) return 'icedcoffee'
  return pic === 'pasta' && words.some((t) => /^(white|creamy?|وايت|ابيض|بيضا)$/.test(t.w)) ? 'alfredo' : pic
}

const known = new Map<string, string | null>()
/** A food's name -> its picture, or null when not sure. Remembered, so long lists stay fast. */
export function picFor(name: string): string | null {
  let p = known.get(name)
  if (p === undefined) known.set(name, (p = lookUp(name)))
  return p
}

/** Pictures of a round plate (or a flat cake) seen from above: on the New food scale these lie down, the rest stand as they are. */
export const FLAT = new Set('baladi basbousa bechamel boiled breakfast chicken eggs fesikh friedchicken halfchicken kofta kunafa mahshi pancakes pastirma pizza ricecake salmon sausage scrambled shrimp steak strips turkey pigeon vineleaves cabbagerolls tawook kebab lambchops wings thigh luncheon salami sardines calamari ringa halloumi lasagna biryani sushi taco quesadilla baklava kahk cheesecake chocolatecake redvelvet onionrings cremecaramel mombar kobeba cauliflower crepe fishchips dumplings qatayef maamoul mahshifelfel fishfillet sauteedmushrooms kebdaeskandarani mahshikosa gollash friedbolti shakshouka rozkhalta sayadeya duck'.split(' '))

/** Every ready picture: its name (under the dish and in the picker), how big it sits on the table (1 = a full plate) and
 *  its colour (the page warms to the last food's). */
export const PICS: Record<string, { name: string; size: number; color: string }> = Object.fromEntries(`eggs|Fried eggs|1|#bd8b48
scrambled|Scrambled eggs|1|#bd9b49
eggwhite|Egg whites|1|#bdac88
boiled|Boiled eggs|1|#bda76b
breakfast|Breakfast plate|1.05|#bd9948
yogurt|Yogurt|.95|#bdb8a9
cottage|Cottage cheese|.95|#bdae84
creamcheese|Cream cheese|.9|#bdaa8b
cheese|White cheese|.85|#bdb094
mozzarella|Mozzarella|.95|#bda56e
milk|Milk|.85|#bdbcb4
chicken|Grilled chicken|1|#bd8852
halfchicken|Half grilled chicken|1.05|#bd7948
friedchicken|Fried chicken|1|#bd8148
strips|Chicken strips|1|#bd8548
liver|Chicken liver|1|#bd8659
beef|Beef cubes|1|#bd8a67
mince|Minced beef|1|#bd865c
kofta|Kofta|1|#bd7a4c
steak|Steak|1|#bd6b4d
sausage|Sausages|1|#bd7548
turkey|Turkey slices|.95|#bd8b64
pastirma|Pastirma|1|#bd6951
tuna|Tuna|.95|#bd9478
fish|Grilled fish|1|#bd915f
salmon|Salmon|1|#bd7f48
fesikh|Fesikh|1|#bd9467
shrimp|Shrimp|1|#bd794e
baladi|Baladi bread|1.05|#bd8b5b
toast|Toast|.95|#bd8548
tortilla|Tortilla|.95|#bd976f
feteer|Feteer|1|#bd8548
rice|White rice|1|#bdb29d
brownrice|Brown rice|1|#bd8c54
vermicelli|Vermicelli rice|1|#bd8d4b
pasta|Pasta|1|#bd8048
potato|Potatoes|1|#bd8348
sweetpotato|Sweet potato|.95|#bd7f48
sweetfries|Sweet potato fries|1|#bd7948
corn|Corn|.95|#bd9748
granola|Granola|1|#bd8851
oats|Oats|1|#bda27d
pops|Choco pops|1|#bd8869
cerelac|Cerelac|.95|#bdab90
ricecake|Rice cake|.85|#bda789
foul|Foul|1|#bd9248
hummus|Hummus|.95|#bd9548
taameya|Taameya|1|#bd8a48
lentil|Lentil soup|1|#bd9548
molokhia|Molokhia|1|#b1bd48
fasolia|Fasolia|1|#bd8548
salad|Salad|1|#bd8f48
cucumbertomato|Cucumber and tomato|.95|#bd6d48
tomato|Tomatoes|.85|#bd6248
pepper|Green pepper|.8|#9cbd48
onion|Onion|.85|#bd7748
avocado|Avocado|.9|#bda648
mango|Mango|.9|#bd9248
watermelon|Watermelon|.95|#bd5748
strawberries|Strawberries|.9|#bd5a48
grapes|Grapes|.9|#bdba48
banana|Banana|.95|#bd9e48
apple|Apple|.8|#bd5948
orange|Orange|.8|#bd8648
dates|Dates|.85|#bd6851
nuts|Mixed nuts|.9|#bd8648
koshary|Koshary|1.1|#bd7948
mahshi|Mahshi|1|#bd8c48
hawawshi|Hawawshi|1|#bd8348
shawerma|Shawerma|1|#bd8a4b
beefshawerma|Beef shawerma|1|#bd854e
chickenrice|Chicken and rice|1.1|#bd8b51
kabsa|Chicken kabsa|1.05|#bd7f48
bechamel|Macarona bechamel|1|#bd8648
chickensoup|Chicken soup|1|#bd9248
tacobowl|Taco bowl|1.05|#bda048
katsu|Chicken katsu|1.05|#bd8548
pizza|Pizza|1.05|#bd8149
burger|Burger|1|#bd8f48
sandwich|Chicken sandwich|1|#bd7e48
tunasandwich|Tuna sandwich|1|#bd8b57
turkeysandwich|Turkey sandwich|1|#bd864e
eggsandwich|Turkey and egg sandwich|1|#bd8e51
bar|Protein bar|.85|#bd7e59
chunk|Protein chunk|.85|#bd8769
whey|Whey protein|.85|#bdb2a0
shake|Chocolate shake|.9|#bd9d89
strawberryshake|Strawberry shake|.9|#bd8c89
vanillashake|Vanilla shake|.9|#bdb5a4
jelly|Jelly|.95|#bd484b
icecream|Chocolate ice cream|.95|#bd8161
vanillaicecream|Vanilla ice cream|.95|#bda682
brownie|Brownie|.85|#bd7b5c
poundcake|Vanilla cake|.85|#bd8648
wafer|Wafer|.85|#bd7b5a
chocolate|Chocolate|.85|#bd745a
cookies|Cookies|.85|#bd8148
croissant|Croissant|.95|#bd8148
donut|Donut|.85|#bd7648
pancakes|Pancakes|1|#bd8448
basbousa|Basbousa|1|#bd8c48
kunafa|Kunafa|1|#bd8248
ricepudding|Rice pudding|.95|#bd9163
chips|Chips|1|#bd9248
popcorn|Popcorn|1|#bd9251
bakerolz|Bake Rolz|.95|#bd8148
puffs|Puffs|.95|#bd8248
spread|Chocolate spread|.8|#bd8365
peanutbutter|Peanut butter|.85|#bd8848
honey|Honey|.8|#bd8748
oil|Oil|.8|#bda848
ghee|Ghee|.8|#bda148
ketchup|Ketchup|.75|#bd5a48
bbq|BBQ sauce|.8|#bd6148
soysauce|Soy or oyster sauce|.8|#bd8964
mayo|Mayonnaise|.8|#bdaf90
burgersauce|Burger sauce|.8|#bd8f63
toum|Garlic dip|.8|#bdad95
coffee|Turkish coffee|.85|#bd864f
latte|Latte|.85|#bd8e59
tea|Tea with milk|.85|#bd7b48
blacktea|Black tea|.85|#bd6348
cola|Cola|.85|#bd7548
juice|Orange juice|.85|#bd9448
lemonwater|Lemon drink|.85|#bdae73
water|Water|.85|#bdbcb8
greentea|Green tea|.85|#bdaa48
icedtea|Iced tea|.85|#bd8648
karkade|Karkade|.85|#bd4852
hotchocolate|Hot chocolate|.85|#bd9077
chocolatemilk|Chocolate milk|.85|#bd937c
icedcoffee|Iced coffee|.85|#bd8655
espresso|Espresso|.8|#bd966b
sahlab|Sahlab|.85|#bda285
mangojuice|Mango juice|.85|#bd9648
guavajuice|Guava juice|.85|#bd7f6f
applejuice|Apple juice|.85|#bd9648
strawberryjuice|Strawberry juice|.85|#bd4f48
watermelonjuice|Watermelon juice|.85|#bd5148
avocadojuice|Avocado juice|.85|#b8bd5c
sugarcane|Sugarcane juice|.85|#bdb95d
lemonmint|Lemon mint|.85|#adbd48
tamrhindi|Tamr hindi|.85|#bd6748
soda|Clear soda|.85|#bcbcbd
orangesoda|Orange soda|.85|#bd8148
energydrink|Energy drink|.85|#bdbab8
butter|Butter|.8|#bda365
labneh|Labneh|.9|#bda75f
cheddar|Cheddar|.8|#bd8f48
halloumi|Halloumi|.95|#bd8a53
roumy|Roumy cheese|.85|#bd9755
wings|Chicken wings|1|#bd834b
thigh|Chicken thighs|1|#bd8c5e
tawook|Shish tawook|1|#bd7d48
kebab|Kebab|1|#bd957a
lambchops|Lamb chops|1|#bd9477
luncheon|Luncheon|.95|#bd8a85
salami|Salami|.95|#bd766f
sardines|Sardines|1|#bda173
calamari|Calamari|1|#bd8a48
ringa|Ringa|1|#bd9b6d
fino|Fino bread|.9|#bd8549
baguette|Baguette|.95|#bd8048
bagel|Bagel|.85|#bd7e48
couscous|Couscous|1|#bd9a55
quinoa|Quinoa|1|#bd9659
cornflakes|Corn flakes|1|#bd9248
mashed|Mashed potatoes|1|#bda363
besara|Besara|.95|#bd9c4d
okra|Bamia (okra)|1|#bd7848
peas|Peas and carrots|1|#bd7948
moussaka|Moussaka|1|#bd7348
babaghanoush|Baba ghanoush|.95|#bd9755
chickpeas|Chickpeas|.95|#bd8848
blackbeans|Black beans|.95|#bd8f86
tunasalad|Tuna salad|1|#bd8856
caesar|Caesar salad|1.05|#bda25d
greeksalad|Greek salad|1.05|#bd7d55
coleslaw|Coleslaw|.95|#bd9260
cucumber|Cucumber|.9|#9dbd5d
carrots|Carrots|.95|#bd8548
lettuce|Lettuce|.95|#a1bd48
broccoli|Broccoli|.9|#9abd55
spinach|Spinach|.9|#90bd48
mushrooms|Mushrooms|.85|#bda489
garlic|Garlic|.75|#bd9d8e
lemon|Lemon|.75|#bd9f48
eggplant|Eggplant|.95|#bd9c85
pear|Pear|.8|#bdac48
peach|Peach|.8|#bd7e48
pineapple|Pineapple|1|#bd9948
kiwi|Kiwi|.75|#bda648
pomegranate|Pomegranate|.85|#bd484d
guava|Guava|.8|#bd8e52
figs|Figs|.8|#bd6958
blueberries|Blueberries|.8|#8698bd
raspberries|Raspberries|.8|#bd484e
apricot|Apricots|.8|#bd8548
plums|Plums|.8|#bd8748
almonds|Almonds|.9|#bd7448
cashews|Cashews|.9|#bd9c6c
peanuts|Peanuts|.9|#bd8b48
walnuts|Walnuts|.9|#bd8148
pistachios|Pistachios|.9|#bd9a63
seeds|Seeds (lebb)|.9|#bdab98
fattah|Fattah|1.05|#bd7048
pigeon|Stuffed pigeon|1.05|#bd7d48
vineleaves|Stuffed vine leaves|1|#bd9d60
cabbagerolls|Cabbage mahshi|1|#bd8c48
spaghetti|Spaghetti bolognese|1|#bd7648
noodles|Noodles|1|#bd9148
lasagna|Lasagna|1|#bd7e48
biryani|Chicken biryani|1.05|#bd8a48
stirfry|Chicken stir fry|1.05|#bd7c48
sushi|Sushi|1|#bd7b55
hotdog|Hot dog|.95|#bd8548
burrito|Burrito|1|#bd8048
taco|Tacos|1|#bd9348
quesadilla|Quesadilla|1|#bd8648
cheesesandwich|Cheese sandwich|.95|#bd8a48
strawberryicecream|Strawberry ice cream|.95|#bd817b
cremecaramel|Creme caramel|.9|#bd8148
waffle|Waffle|.9|#bd8548
muffin|Muffin|.8|#bd8148
cheesecake|Cheesecake|.95|#bd9256
chocolatecake|Chocolate cake|.95|#bd8972
omali|Om ali|.95|#bd8548
baklava|Baklava|.95|#bd8d48
zalabya|Zalabya|.95|#bd8248
kahk|Kahk|.95|#bda184
biscuits|Biscuits|.8|#bd8448
oreo|Oreo|.8|#bd9686
halawa|Halawa|.85|#bda274
jam|Jam|.8|#bd5048
tahini|Tahini|.8|#bda07e
mustard|Mustard|.8|#bd9d48
fries|French fries|1|#bd8748
fishburger|Fish burger|1|#bd8248
veggieburger|Veggie burger|1|#bd8548
alfredo|White sauce pasta|1|#bda16b
clubsandwich|Club sandwich|1|#bd8e57
curry|Chicken curry|1|#bd7c48
onionrings|Onion rings|1|#bd7948
blueberrymuffin|Blueberry muffin|.8|#bd834a
redvelvet|Red velvet cake|.95|#bd6f5e
fruitsalad|Fruit salad|1|#bd7c48
applepie|Apple pie|.95|#bd8d57
mushroomsoup|Mushroom soup|1|#bda686
mombar|Mombar|1|#bd8258
kobeba|Kobeba|1|#bd7a50
kosa|Kosa with meat|1|#bd6a48
qolqas|Qolqas|1|#93bd5a
cauliflower|Fried cauliflower|1|#bd8d4d
crepe|Crepe|1|#bd9668
fishchips|Fish and chips|1|#bd8a48
dumplings|Dumplings|1|#bd9e75
qatayef|Qatayef|1|#bd8a48
cantaloupe|Cantaloupe|.95|#bd8548
cherries|Cherries|.8|#bd4854
coconut|Coconut|.95|#bdaa9a
pricklypear|Prickly pear|.9|#bd7448
beetroot|Beetroot|.9|#bd4868
guacamole|Guacamole|.95|#a8bd5c
maamoul|Maamoul|.95|#bda070
smoothiebowl|Smoothie bowl|1|#a672bd
fruittart|Strawberry tart|.95|#bd5a4c
mahshifelfel|Mahshi felfel|1|#bd8a48
fishfillet|Fish fillet|1|#bd9a5a
sauteedmushrooms|Cooked mushrooms|1|#bd9468
koftaroz|Kofta roz|1|#bd6a48
kawarea|Kawarea|1|#bda050
torly|Torly|1|#bd7448
kebdaeskandarani|Kebda eskandarani|1|#bd8a66
sabanekh|Sabanekh with meat|1|#a0bd50
mahshikosa|Mahshi kosa|1|#a8bd50
batatesferakh|Potato tray with chicken|1.05|#bd7448
gollash|Gollash with meat|1|#bd9048
friedbolti|Fried bolti|1|#bd8448
rozmeammar|Roz me'ammar|1|#bd9a58
fasoliabeida|Fasolia beida|1|#bd6a48
shakshouka|Shakshouka|1|#bd6448
rozkhalta|Roz bel khalta|1|#bd8a58
sayadeya|Sayadeya|1|#bd8048
duck|Roast duck|1.05|#bd7848`.split('\n').map((l) => { const [key, name, size, color] = l.split('|'); return [key, { name, size: Number(size), color }] }))

/** The food groups on Add food, in order, with the pictures that belong to each (also the picture picker's order). */
export const GROUPS: { id: string; name: string; pics: string[] }[] = [
  ['dairy', 'Dairy & eggs', 'eggs scrambled eggwhite boiled breakfast yogurt cottage cheese creamcheese mozzarella labneh cheddar halloumi roumy butter milk'],
  ['meat', 'Meat & fish', 'chicken halfchicken duck friedchicken strips thigh wings tawook liver kebdaeskandarani beef steak mince kofta kebab lambchops sausage turkey luncheon salami pastirma tuna sardines fish fishfillet friedbolti salmon shrimp calamari fesikh ringa'],
  ['carbs', 'Bread & rice', 'baladi toast fino baguette bagel tortilla feteer rice brownrice vermicelli couscous quinoa pasta noodles potato fries mashed sweetpotato sweetfries corn granola oats cornflakes pops cerelac ricecake'],
  ['veg', 'Beans, veg & fruit', 'foul taameya hummus besara babaghanoush chickpeas blackbeans lentil molokhia okra peas fasolia moussaka fasoliabeida torly kosa qolqas sabanekh cauliflower salad cucumbertomato greeksalad caesar tunasalad coleslaw tomato cucumber pepper onion garlic lemon carrots lettuce spinach broccoli beetroot mushrooms sauteedmushrooms eggplant avocado mango banana apple orange pear peach apricot plums figs guava kiwi pineapple pomegranate strawberries raspberries blueberries watermelon cantaloupe cherries grapes coconut pricklypear fruitsalad dates nuts almonds cashews peanuts walnuts pistachios seeds'],
  ['meals', 'Meals', 'koshary mahshi mahshifelfel mahshikosa mombar kobeba vineleaves cabbagerolls pigeon fattah kawarea koftaroz batatesferakh gollash shakshouka rozmeammar rozkhalta sayadeya hawawshi shawerma beefshawerma chickenrice kabsa biryani bechamel lasagna spaghetti alfredo chickensoup mushroomsoup curry stirfry dumplings tacobowl katsu sushi fishchips crepe pizza burger fishburger veggieburger hotdog sandwich clubsandwich onionrings tunasandwich turkeysandwich eggsandwich cheesesandwich burrito taco quesadilla'],
  ['protein', 'Protein', 'bar chunk whey shake strawberryshake jelly'],
  ['snacks', 'Snacks', 'icecream vanillaicecream strawberryicecream vanillashake brownie poundcake chocolatecake redvelvet cheesecake muffin blueberrymuffin wafer chocolate cookies oreo biscuits croissant donut waffle pancakes basbousa kunafa baklava zalabya qatayef kahk maamoul fruittart applepie smoothiebowl omali ricepudding cremecaramel bakerolz puffs chips popcorn spread peanutbutter halawa jam honey'],
  ['sauces', 'Oils & sauces', 'guacamole oil ghee ketchup mustard bbq mayo burgersauce toum tahini soysauce'],
  ['drinks', 'Drinks', 'tea blacktea greentea icedtea karkade coffee espresso latte icedcoffee hotchocolate chocolatemilk sahlab juice mangojuice guavajuice strawberryjuice applejuice watermelonjuice avocadojuice sugarcane tamrhindi lemonwater lemonmint cola orangesoda soda energydrink water'],
].map(([id, name, pics]) => ({ id, name, pics: pics.split(' ') }))

const GROUP_OF = new Map(GROUPS.flatMap((g) => g.pics.map((p, i) => [p, { id: g.id, order: i }] as const)))
/** No sure picture: the group from words in the name. */
const GUESS: [RegExp, string][] = [
  [/pre-?workout|drink|juice|coffee|cola|عصير/, 'drinks'], [/sauce|mayo|ghee|butter|oil|dressing/, 'sauces'], [/protein (jelly|chunk|pudding)|whey/, 'protein'],
  [/cake|pops|rolz|wafer|chocolate|biscuit|cookie|chips/, 'snacks'], [/cottage|juhayna|yog|cheese|milk/, 'dairy'],
  [/pastirma|sausage|fish|salmon|shrimp|chicken|beef|سمك/, 'meat'], [/bread|pasta|noodle|oat/, 'carbs'], [/salad|apple|banana|orange|fruit|bean/, 'veg'],
]

/** Where a food sits on Add food: its group and its place in it (things that look alike stay together). */
export function groupOf(name: string, category?: string, pic?: string): { id: string; order: number } {
  if (category === 'combo' || category === 'restaurant') return { id: 'meals', order: category === 'combo' ? 0 : 1 }
  const g = GROUP_OF.get((pic && pic !== 'pack' ? pic : picFor(name)) ?? '')
  return g ?? { id: GUESS.find(([re]) => re.test(norm(name)))?.[1] ?? 'other', order: 50 }
}

/** Words that are never a food on their own, so they don't become an unknown dish. */
const FILLER = new Set('a an some the i had ate have my me for of and with on in then today breakfast lunch dinner snack small big large medium little cup plate bowl glass piece slice can loaf portion serving spoon tbsp tsp g gm gram ml kg x half quarter one two three four five six seven eight nine ten couple more extra also just من مع كلت اكلت نص ربع طبق كوبايه رغيف'.split(' ').map(singular))
/** Where one food ends and the next starts: commas, new lines, "and", "plus", "with"… (not "tea with milk"). */
const CUT = /(?<!\d),|,(?!\d)|[،;\n+&.!](?!\d)|\band\b|\bplus\b|\bthen\b|(?<!\b(?:tea|rice) )\bwith\b|(?<=\s)و(?=\s)|(?<=\s)مع(?=\s)/giu
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/** A food in a typed sentence. `pic` null = no picture for it (it is still listed, never dropped). */
export interface Dish {
  key: string
  pic: string | null
  name: string
  /** Where its words are in the text, so they can be marked while typing. */
  b: number
  e: number
  /** Not recognised and still being typed: wait before showing it. */
  open?: boolean
}

/** "chocolate granola", "strawberry yogurt": one food and its flavour, not two foods. */
const isTaste = (a: string, b: string): boolean =>
  (a === 'chocolate' && b !== 'chocolate') || (TOPPING.has(a) && DESSERT.has(b)) || (['strawberries', 'peanutbutter', 'banana'].includes(a) && ['yogurt', 'shake', 'bar', 'whey', 'granola', 'jelly'].includes(b))

/** What the plate calls it: your own words when they fit its rim, or else the picture's name. A lookalike never renames your food. */
function called(said: string, pic: string): string {
  const t = said.replace(/\s+/g, ' ').trim()
  // Arabic letters join, so they can't be set one by one around a rim.
  return /^[a-z][a-z '-]{2,23}$/i.test(t) && splitWords(t).every((w) => IN_VOCAB.has(w.w) || PLAIN_WORDS.has(w.w)) ? capital(t) : PICS[pic].name
}

const ONE_NAME = set('eggsandwich cheesesandwich turkeysandwich clubsandwich alfredo spaghetti stirfry lemonmint fishchips')

/** Written side by side, the first only describes the second: "honey garlic chicken", "blueberry bagel", "turkey meatballs". */
const DESCRIBES: [Set<string>, Set<string>][] = [
  [set('lemon garlic honey butter bbq mustard soysauce roumy mushrooms walnuts cashews mango ketchup'), all(MAINS, set('mince fries mashed potato carrots peanuts almonds cashews nuts shrimp burger'))],
  [set('chicken beef turkey mince'), set('sausage kofta kebab tawook strips luncheon salami burrito taco quesadilla croissant')],
  [all(CHEESES, VEG, set('salmon turkey burger')), set('croissant bagel burrito taco quesadilla pizza muffin')],
  [SWEETS, set('bagel muffin blueberrymuffin croissant donut waffle pancakes vermicelli baladi toast')],
  [set('apple peach lemon blacktea'), set('greentea icedtea')], [set('cherries lemon'), set('cola soda energydrink')], [set('oats milk almonds'), set('latte coffee icedcoffee')],
  [set('peanutbutter cheese mushrooms'), set('burger')], [set('garlic'), set('fino')], [set('stirfry'), set('pizza')], [CHEESES, set('biscuits')], [set('creamcheese onion cheese'), set('chips')], [set('cookies'), set('bar shake vanillashake icecream vanillaicecream')],
]
/** "ham and mushroom pizza", "orange and carrot juice": one food, though there is an "and" in it. */
const ONE_WITH: [Set<string>, RegExp][] = [
  [all(CHEESES, VEG, set('chicken beef turkey luncheon tuna sausage pastirma salami')), /\b(pizza|sandwich|toastie|panini|omelette?|croissant|burrito|quesadilla|wrap|pie|lasagna)s?\W*$/i],
  [set('chicken corn mushrooms tomato lentil'), /\b(corn|noodle|tomato|mushroom|vegetable) soup\W*$/i],
  [all(CHEESES, set('cucumber tomato lettuce watermelon')), /\b(tomato|cucumber|feta|cheese|onion) salad\W*$/i],
  [set('orange apple mango carrots strawberries pineapple lemon peach guava'), /\b(juice|smoothie)\W*$/i],
]
const SAYING = /\b(salt (and|&|n) (vinegar|pepper)|cookies (and|&|n) cream|sour cream (and|&|n) onion|ben (and|&|n) jerry)/gi
/** Joins words that only describe to the food behind them, also with one unknown word between ("honey glazed salmon"). */
function describe(part: string, words: Word[], hits: Hit[]): Hit[] {
  if (/[^\x20-\x7e]/.test(part)) return hits
  const out = [...hits]
  for (let k = out.length - 2; k >= 0; k--) {
    const h = out[k], next = out[k + 1], gap = words.slice(h.j, next.i)
    if (gap.length > 1 || gap.some((t) => AND.has(t.w) || t.w === 'with' || /^\d/.test(t.w) || NUMBERS.has(t.w))) continue
    if (words.slice(Math.max(0, h.i - 1), h.i).some((t) => /^\d/.test(t.w) || NUMBERS.has(t.w))) continue
    if (!DESCRIBES.some(([a, b]) => a.has(h.pic!) && b.has(next.pic!)) && !(next.pic === 'croissant' && /^egg$/i.test(part.slice(h.b, h.e)))) continue
    out.splice(k, 2, { ...next, i: h.i, b: h.b, pic: picFor(part.slice(h.b, next.e)) ?? next.pic })
  }
  return out
}
/** Whether an "and" only joins two parts of one food's name. */
function oneName(left: string, right: string): boolean {
  const a = splitWords(left), l = findFoods(a)
  if (l.length !== 1 || !l[0].pic || l[0].i !== 0 || l[0].j !== a.length) return false
  if (l[0].pic === 'salad') return false
  const before = splitWords(right)
  return before.length > 1 && findFoods(before).every((h) => h.pic !== 'chocolate' && !(/^(rice|fries|potato|eggs)$/.test(h.pic ?? '') && !/omelette?s?\W*$/i.test(right)))
    && ONE_WITH.some(([set, end]) => set.has(l[0].pic!) && end.test(right))
}

export function scanFoods(text: string): Dish[] {
  const parts: [number, number, boolean, boolean][] = []
  let from = 0, one = false
  const whole = findFoods(splitWords(text.replace(/&/g, 'n'))).filter((h) => h.j - h.i > 2 && ONE_NAME.has(h.pic!))
  const said = [...text.matchAll(SAYING)]
  const cuts = [...text.matchAll(CUT)]
  for (const [k, c] of cuts.entries()) {
    if (whole.some((h) => c.index > h.b && c.index < h.e) || said.some((m) => c.index > m.index && c.index < m.index + m[0].length)) continue
    if (/^(and|&|\+)$/i.test(c[0]) && oneName(text.slice(from, c.index), text.slice(c.index + c[0].length, cuts[k + 1]?.index ?? text.length))) { one = true; continue }
    parts.push([from, c.index, true, one]); from = c.index + c[0].length; one = false
  }
  parts.push([from, text.length, false, one])
  const out: Dish[] = []
  const seen: Record<string, number> = {}
  for (const [b, e, closed, joined] of parts) {
    const part = text.slice(b, e)
    if (/^[^\p{L}]*meat only[^\p{L}]*$/iu.test(part)) continue
    const words = foodWords(splitWords(part))
    let hits = findFoods(words)
    const dish = understand(words, hits)
    if (dish?.pic) {
      // "mushroom burger", "pizza sausage": the topping is part of the dish. "2 eggs pizza" is two foods.
      const own = dish.hit, counted = (h: Hit) => words.slice(Math.max(0, h.i - 1), h.i).some((t) => /^\d/.test(t.w) || NUMBERS.has(t.w))
      const part = dish.part.filter((h) => !counted(h) && !(/^و/.test(words[h.i].w) && !IN_VOCAB.has(words[h.i].w)) && (h.i < own.i || !words.slice(own.j, h.i).some((t) => AND.has(t.w))))
      const apart = dish.part.length > part.length && dish.pic === 'chickenrice'
      hits = hits.filter((h) => !part.includes(h) && (h === own || h.pic !== own.pic))
      if (dish.pic === 'chickenrice' && !apart) hits = hits.filter((h) => h === own || h.pic !== 'rice')
      if (!hits.includes(own)) hits = [...hits, own].sort((x, y) => x.i - y.i)
      own.b = Math.min(own.b, ...part.map((h) => h.b))
      own.e = Math.max(own.e, ...part.map((h) => h.e))
      if (!apart) own.pic = dish.pic
    }
    hits = hits.filter((h) => h.pic?.[0] !== '~')
    const same = joined ? picFor(part) : null
    if (same && hits.length) hits = [{ ...hits[0], pic: same, j: hits[hits.length - 1].j, e: Math.max(...hits.map((h) => h.e)) }]
    hits = describe(part, words, hits)
    if (hits.length === 1 && hits[0].pic) hits[0].pic = picFor(part) ?? hits[0].pic
    if (hits.length && dish?.pic !== null && hits.every((h) => h.pic) && (dish?.pic || !vetoed(words, hits))) {
      for (const [k, h] of hits.entries()) {
        const next = hits[k + 1]
        if (next?.i === h.j && isTaste(h.pic!, next.pic!)) { next.b = h.b; continue }
        const last = hits[k - 1]
        if (last?.j === h.i && DESSERT.has(last.pic!) && TOPPING.has(h.pic!)) { out[out.length - 1].e = b + h.e; continue } // "kunafa mango"
        const n = (seen[h.pic!] = (seen[h.pic!] ?? 0) + 1)
        out.push({ key: h.pic! + (n > 1 ? `#${n}` : ''), pic: h.pic, name: called(part.slice(h.b, h.e), h.pic!), b: b + h.b, e: b + h.e })
      }
      continue
    }
    const rest = [...part.matchAll(/[\p{L}\p{M}']+/gu)].filter((m) => !FILLER.has(singular(norm(m[0]))))
    if (!rest.length || norm(rest.map((r) => r[0]).join('')).length < 3) continue
    const x = rest[0].index, last = rest[rest.length - 1], y = last.index + last[0].length
    const name = capital(part.slice(x, y).trim())
    if (out.some((o) => o.name === name)) continue
    // A dish with no single sure food still gets its own picture when the whole name has one.
    out.push({ key: `?${norm(name)}`, pic: null, name, b: b + x, e: b + y, open: !closed })
  }
  return out
}

/** Search that forgives a typo: every typed word is part of the name, or one letter off one of its words. */
export function fuzzyHas(name: string, query: string): boolean {
  const n = norm(name), words = splitWords(name)
  return splitWords(query).every((q) => n.includes(q.w) || words.some((x) => near(x.w, q.w)))
}

/** True when a saved food could be one of the things in the text (its name shares a word, or it has the same picture). */
export function mentions(name: string, text: string, dishes = scanFoods(text)): boolean {
  const pic = picFor(name)
  if (pic && dishes.some((d) => d.pic === pic)) return true
  const words = splitWords(name)
  return splitWords(text).some((t) => t.w.length > 2 && !/^\d/.test(t.w) && !FILLER.has(t.w) && !AFTER.has(t.w) && words.some((w) => near(w.w, t.w) || near(t.w, w.w)))
}
