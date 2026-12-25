/**
 * Which picture a food gets, from its name, and which foods a typed sentence talks about. All of it runs on the phone,
 * offline. One rule everywhere: a picture is only used when the name is a sure match. The covered dish beats a wrong one.
 */

/**
 * Picture key: the phrases that mean it (English, Egyptian Arabic in Latin letters, Arabic). A line that starts with "-"
 * lists known foods there is NO picture for, so they never borrow a wrong one ("sweet potato" is not "potato").
 * Phrases are written the way norm() writes them: ه for ة, singular, no accents.
 */
const PHRASES = `eggs:egg,fried egg,omelette,omelet,beid,بيض,بيضه,بيضات
scrambled:scrambled egg,egg scrambled
eggwhite:egg white,egg white omelette,egg white omelet,white of egg,بياض بيض,بياض البيض
boiled:boiled egg,egg boiled,بيض مسلوق
breakfast:breakfast plate,breakfast platter
baladi:baladi bread,baladi,bread,pita,pita bread,aish,3eish,eish,aish baladi,عيش,عيش بلدي,خبز
toast:toast,توست
tortilla:tortilla,tortilla bread
feteer:feteer,fiteer,feteer meshaltet,fiteer meshaltet,feteer meshaltit,فطير,فطير مشلتت,فطيره
foul:foul,ful,fool medames,ful medames,foul medames,fava bean,فول
taameya:taameya,taamia,taamiya,ta3meya,ta3miya,falafel,طعميه,فلافل
koshary:koshary,koshari,kushari,كشري
molokhia:molokhia,molokheia,molokhya,mulukhiyah,ملوخيه
mahshi:mahshi,mahshi felfel,mahshi felfel a5dar,mahshi felfel a5dar masry,محشي فلفل,محشي فلفل اخضر,stuffed pepper,stuffed green pepper,محشي
hawawshi:hawawshi,hawawshy,hawashi,حواوشي
fasolia:fasolia,fasolya,green bean,فاصوليا
lentil:lentil soup,shorbet ads,shorbet adas,adas soup,ads soup,شوربه عدس,عدس
chickensoup:chicken soup,chicken noodle soup,chicken vermicelli soup,shorbet ferakh,شوربه فراخ,شوربه دجاج
salad:salad,green salad,garden salad,vegetable salad,baladi salad,salata,salata baladi,salata khadra,سلطه,سلطه خضرا,سلطه خضراء,سلطه بلدي
cucumbertomato:cucumber and tomato,tomato and cucumber,cucumber tomato,tomato cucumber,cucumber tomato salad,tomato cucumber salad,cucumber and tomato salad,tomato and cucumber salad,خيار وطماطم,طماطم وخيار
rice:rice,white rice,roz,رز,ارز
brownrice:brown rice,brown basmati rice,رز بني,ارز بني
ricepudding:rice pudding,roz bel laban,roz be laban,رز بلبن,رز باللبن,ارز بلبن,ارز باللبن
kabsa:kabsa,chicken kabsa,kabsa rice,chicken kabsa rice,كبسه,كبسه فراخ,كبسه دجاج
vermicelli:vermicelli rice,rice vermicelli,rice with vermicelli,roz bel shaareya,رز بالشعريه
pasta:pasta,penne,penne pasta,macarona,makarona,macaroni,مكرونه
bechamel:macarona bechamel,makarona bechamel,macaroni bechamel,pasta bechamel,bechamel pasta,مكرونه بشاميل
chickenrice:chicken and rice,half chicken and rice,half chicken with rice,half grilled chicken and rice,half grilled chicken with rice,chicken rice,chicken with rice,rice and chicken,rice with chicken,chicken plate,chicken tikka plate
tacobowl:taco bowl,chicken taco bowl,burrito bowl,chicken burrito bowl
katsu:katsu,chicken katsu,katsu chicken,katsu chicken bowl,chicken katsu bowl,katsu bowl,katsu curry,chicken katsu curry
chicken:chicken,chicken breast,half chicken breast,grilled chicken,ferakh,فراخ,دجاج,فراخ مشويه
halfchicken:half chicken,half grilled chicken,grilled half chicken,half charcoal chicken,charcoal chicken,rotisserie chicken,نص فرخه,نص فرخه مشويه,فرخه مشويه
friedchicken:fried chicken,crispy fried chicken,broasted chicken,broast,kfc,بروست,فراخ مقليه,فراخ بروست
strips:fried chicken strip,fried chicken nugget,popcorn chicken,chicken popcorn,فراخ بانيه,فراخ بانيه مقليه,chicken strip,strip,chicken nugget,nugget,breaded chicken,breaded chicken fillet,chicken tender,crispy chicken,بانيه,pane
sandwich:chicken sandwich,chicken honey mustard sandwich,chicken burger,zinger
tunasandwich:tuna sandwich
turkeysandwich:turkey sandwich,turkey breakfast sandwich,smoked turkey sandwich,turkey cheese sandwich,turkey and cheese sandwich
eggsandwich:turkey omelette sandwich,turkey egg sandwich,turkey and egg sandwich,egg and turkey sandwich
shawerma:shawarma,shawerma,shawrma,chicken shawarma,chicken shawerma,chicken shawrma,shawarma sandwich,shawerma sandwich,shawrma sandwich,chicken shawarma sandwich,chicken shawerma sandwich,chicken shawrma sandwich,shawarma wrap,shawerma wrap,chicken shawarma wrap,chicken shawerma wrap,chicken wrap,شاورما,شاورما فراخ
beefshawerma:beef shawarma,beef shawerma,beef shawrma,meat shawarma,meat shawerma,meat shawrma,beef shawarma sandwich,beef shawerma sandwich,beef shawarma wrap,beef shawerma wrap,meat shawarma sandwich,meat shawerma sandwich,شاورما لحمه,شاورما لحم
burger:burger,beef burger,cheeseburger,cheese burger,beefburger,hamburger,big mac,برجر,برجر لحمه
pizza:pizza,margherita pizza,pizza margherita,cheese pizza,بيتزا
tuna:tuna,tuna fish,تونه
fish:fish,grilled fish,tilapia,bolti,سمك,سمك مشوي,بلطي
shrimp:shrimp,prawn,جمبري
salmon:salmon,salmon fish,salmon steak,سلمون,سالمون
fesikh:fesikh,feseekh,fseekh,fesikh fillet,فسيخ
liver:liver,chicken liver,kebda,كبده
beef:beef,beef cube,meat,lahma,لحمه
mince:minced beef,beef mince,mince,minced meat,لحمه مفرومه
kofta:kofta,beef kofta,kofta beef,kofta kebab,كفته,كفته مشويه
steak:steak,beef steak,ribeye,ribeye steak,sirloin steak,fillet steak,ستيك
sausage:sausage,beef sausage,sogok,sogo2,سجق
turkey:turkey,turkey slice,turkey breast
pastirma:pastirma,basterma,bastirma,basturma,بسطرمه
yogurt:yogurt,yoghurt,greek yogurt,zabadi,high protein plain,زبادي
cheese:cheese,white cheese,feta,gebna,جبنه
creamcheese:cream cheese,philadelphia,philadelphia cheese,philadelphia cream cheese,جبنه كريمي
mozzarella:mozzarella,mozzarella cheese,موتزاريلا,موتزريلا,موزاريلا
cottage:cottage cheese,karish cheese,areesh cheese,gebna areesh,gebna karish,جبنه قريش,قريش
milk:milk,laban,لبن,حليب
tea:tea,tea with milk,shay bel laban,شاي بلبن,shay,شاي
blacktea:black tea,red tea,shay sada,شاي احمر,شاي اسود,شاي ساده
coffee:coffee,black coffee,turkish coffee,ahwa,قهوه,قهوه تركي
latte:latte,قهوه بلبن,قهوه باللبن,قهوه بحليب,قهوه بالحليب,cafe latte,coffee latte,latte coffee,cappuccino,milk coffee,coffee milk,لاتيه,كابتشينو,كابوتشينو
water:water,mineral water,still water,water bottle,bottle water,bottled water,مياه,ميه,مياه معدنيه
cola:cola,coca cola,coke,pepsi,كولا,كوكاكولا,كوكا كولا,بيبسي
juice:orange juice,mango juice,peach juice,juice,عصير برتقال,عصير مانجو,عصير مانجا
lemonwater:lemon water,water with lemon,pre workout drink,preworkout drink,lemonade,lemon juice,عصير لمون,عصير ليمون,لمون,ليموناده
mango:mango,مانجو,مانجا
banana:banana,موز,موزه
apple:apple,تفاح,تفاحه
orange:orange,برتقال,برتقاله
avocado:avocado,افوكادو
watermelon:watermelon,batikh,battikh,bateekh,بطيخ
strawberries:strawberry,strawberries,farawla,فراوله
grapes:grape,green grape,عنب
tomato:tomato,tamatem,طماطم
onion:onion,brown onion,white onion,بصل
pepper:green pepper,bell pepper,green bell pepper,capsicum,فلفل اخضر,فلفل رومي
corn:corn,sweet corn,corn on the cob,ذره,ذره مشويه
nuts:mixed nut,nut,مكسرات
dates:date,tamr,balah,بلح,تمر
potato:potato,roast potato,potato wedge,french frie,frie,potato frie,batates,بطاطس
sweetfries:sweet potato frie
sweetpotato:sweet potato,batata,بطاطا
hummus:hummus,houmous,hommos,حمص بطحينه,حمص بالطحينه
granola:granola,muesli
oats:oat,oatmeal,porridge,شوفان
pops:choco pop,coco pop,chocolate cereal,كوكو بوبس
cerelac:cerelac,سيريلاك
honey:honey,3asal,عسل
spread:chocolate spread,hazelnut spread,nutella
peanutbutter:peanut butter,زبده فول سوداني,زبده الفول السوداني
ketchup:ketchup,كاتشب
bbq:bbq sauce,barbecue sauce,barbeque sauce,صوص باربكيو,باربكيو
mayo:mayo,mayonnaise,مايونيز
soysauce:soy sauce,soya sauce,oyster sauce,صويا صوص,صوص صويا
burgersauce:burger sauce,texas sauce,thousand island,thousand island sauce,special sauce,صوص برجر
toum:toum,tomeya,tomeyya,garlic dip,garlic sauce,toum garlic dip,توميه,ثوميه
ghee:ghee,samna,samna baladi,سمنه,سمن,سمنه بلدي
oil:oil,olive oil,corn oil,avocado oil,زيت زيتون,زيت
bar:bar,protein bar,whey protein bar,snickers,chocolate bar
chunk:protein chunk,chocolate protein chunk
jelly:jelly,protein jelly,jello,جيلي
whey:whey,whey protein,protein powder,protein scoop,scoop protein
shake:protein shake,shake,chocolate shake,chocolate milkshake
vanillashake:vanilla milkshake,vanilla shake,vanilla protein shake
strawberryshake:strawberry shake,strawberry milkshake,strawberry protein shake
icecream:ice cream,chocolate ice cream
vanillaicecream:vanilla ice cream,ايس كريم فانيليا
brownie:brownie
poundcake:pound cake,vanilla pound cake,vanilla cake,sponge cake
wafer:wafer,wafer roll
basbousa:basbousa,basboosa,بسبوسه
kunafa:kunafa,konafa,kunafeh,knafeh,كنافه
cookies:cookie,chocolate chip cookie,choc chip cookie,كوكيز
chocolate:chocolate,dark chocolate,milk chocolate,dairy milk,cadbury dairy milk,شوكولاته,شيكولاته
croissant:croissant,كرواسون
pancakes:pancake,protein pancake,بان كيك,بانكيك
donut:donut,doughnut,دونات
bakerolz:bake rolz,bake rolz sweet chilli,bakerolz,bake roll,bagel chip,bread chip
puffs:puff,protein puff,cheese puff
chips:chip,potato chip,crisp,potato crisp,chipsy,lay,lay chip,شيبس,شيبسي
popcorn:popcorn,فشار
ricecake:rice cake
-:fried rice,chocolate milk,condensed milk,coconut milk,almond milk,milk powder,green tea,iced tea,ice tea,tea bag,honey mustard,strawberry ice cream,mango ice cream,pistachio ice cream,date syrup,apple juice,guava juice,strawberry juice,grape juice,cream puff,ground turkey,chicken wing,chicken thigh,beef jerky,oil free,fried fish,breaded fish,smoked fish,canned fish,fish finger,fish stick,fish cake,fried shrimp,breaded shrimp,سمك مقلي,سمك بانيه,جمبري مقلي
-:tuna salad,chicken salad,caesar salad,greek salad,fruit salad,pasta salad,potato salad,egg salad,tahini salad,yogurt salad,cheese salad,سلطه تونه,سلطه فراخ,سلطه طحينه,سلطه زبادي,سلطه فواكه,shawarma rice,shawerma rice,shawarma plate,shawerma plate,veggie burger,fish burger,shrimp burger,burger bun,white sauce pasta,alfredo pasta,pesto pasta,pasta sauce,pizza sauce,pizza dough,salad dressing,egg mayo,tuna mayo,chicken mayo,jelly bean
-:chicken kofta,kofta rice,cream of chicken soup,smoked salmon,tuna steak,chicken steak,fish steak,cheese steak,philly cheese steak,cauliflower steak,air fried chicken,popcorn shrimp,meat kabsa,beef kabsa,كبسه لحمه,كبسه لحم,avocado juice,watermelon juice,tomato juice,tomato paste,sun dried tomato,عصير بطيخ,عصير فراوله,عصير افوكادو,عصير عنب,ورق عنب,grape leaf,grape leave,vine leave,stuffed grape leave,hot chocolate,white chocolate,chocolate chip,chocolate drink,tortilla chip,corn chip,rice chip,rice crisp,apple crisp,corn bread,baby corn,onion ring,green onion,spring onion,red onion,red pepper,yellow pepper,red bell pepper,yellow bell pepper,black pepper,chili pepper,hot pepper,mozzarella stick,rice water,coconut water,sparkling water,soda water,matcha latte,chai latte,pine nut,hot dog`

/** Words that turn a food into a different dish: "rice soup" is not rice. */
const VETO_WORDS = 'soup shorba shorbet شوربه salad سلطه pizza بيتزا pasta مكرونه macaroni spaghetti pie cake wrap shawarma shawerma شاورما taco burrito noodle stew tagine طاجن casserole sandwich سندوتش burger برجر mayo mayonnaise jelly jam eggplant aubergine besara biryani kabsa كبسه fatta فته fattah pudding pancake waffle croissant cookie biscuit muffin donut feteer فطير hawawshi حواوشي taameya طعميه falafel lasagna bechamel بشاميل sausage sogok سجق kofta كفته hotdog hot-dog butter peanut flour vinegar cracker chip crisp popcorn vanilla smoothie lemonade coffee قهوه latte cappuccino cola pepsi salmon shrimp fish سمك steak wing thigh drumstick mashed water sauce dip dressing seasoning flavoured flavored curry kebab كباب risotto sushi patty bun dough عصير'

/** These must be typed right: one letter off is often another word. */
const EXACT = new Set('crispy fried cheesy juicy toasted roasted baked grilled water butter better broast'.split(' '))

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

/** A food phrase found in a list of words: words i..j, text b..e. */
interface Hit { pic: string | null; i: number; j: number; b: number; e: number }

/** Every food phrase in the words, longest first, never overlapping. */
function findFoods(words: Word[]): Hit[] {
  const out: Hit[] = []
  for (let i = 0; i < words.length;) {
    let hit: Phrase | undefined
    for (const exact of [true, false]) {
      hit = PHRASE_LIST.find((p) => i + p.words.length <= words.length
        && p.words.every((t, k) => (exact ? words[i + k].w === t : near(words[i + k].w, t))))
      if (hit) break
    }
    if (hit) {
      const j = i + hit.words.length
      out.push({ pic: hit.pic, i, j, b: words[i].b, e: words[j - 1].e })
      i = j
    } else i++
  }
  return out
}

/** Words that may follow a food without changing what it is. Anything else after it means "not sure". */
const AFTER = new Set('cooked grilled roasted roast baked boiled fried scrambled raw fresh frozen large medium small light low full fat cream zero sugar free plain batch breast piece slice portion cup can pack packet bag box loaf plate bowl glass spray cooking lactose lobe cube fillet khadra organic diet homemade healthy high protein skimmed whole wheat brown white baladi please today yesterday again too each only extra more about و مشويه مشوي مسلوق مسلوقه محمره محمر مقلي مقليه بلدي بسمتي بيضا بيضاء ابيض طازه طازج بالزيت كامل الدسم خالي خضرا خضراء جم جرام طبق رغيف'.split(' ').map((w) => singular(norm(w))))
/** For these, an unknown word in front matters too: oat milk, ginger tea. */
const FRONT = new Set(['milk', 'tea', 'blacktea', 'coffee', 'water'])
const FRONT_OK = new Set('ml g glass bottle natural litre liter lamar juhayna almarai beyti labanita dina farm cow skimmed skim full fat cream half low light fresh cold hot warm zero of cup a an the i had with and my small big large'.split(' '))
const NUMBERS = new Set('a an one two three four five six seven eight nine ten half quarter couple واحد واحده اتنين تلاته تلات اربعه اربع خمسه خمس نص ربع'.split(' '))
/** After another food these are a different dish ("chicken mayo", "tuna pasta"), so the pair has no sure picture. */
const MIXED = new Set(['ketchup', 'bbq', 'mayo', 'ghee', 'oil', 'honey', 'salad', 'pasta', 'water', 'chocolate', 'soysauce', 'burgersauce', 'toum'])
/** A main dish named with something else ("steak and rice") has no one sure picture. */
const MAIN = new Set(['kofta', 'salmon', 'steak', 'sausage', 'fesikh', 'kabsa', 'halfchicken', 'friedchicken', 'bechamel'])

/** In front of another food these make it a different one ("banana milk", "oat bread", "fish burger")... */
const FLAVOUR = new Set(['banana', 'apple', 'orange', 'oats', 'coffee', 'cola', 'fish', 'shrimp', 'strawberries', 'watermelon', 'grapes', 'nuts', 'peanutbutter'])
/** ...except here, where they are only its flavour ("banana yogurt"). */
const FLAVOURED = new Set(['yogurt', 'shake', 'bar', 'whey', 'granola', 'oats', 'jelly'])

/** True when a word before or after the food makes it unsure what it is. */
function unsure(words: Word[], hits: Hit[]): boolean {
  if (!hits.length) return false
  const last = hits[hits.length - 1]
  for (let i = last.j; i < words.length; i++) {
    const w = words[i].w
    if (/^x?\d/.test(w)) { i++; continue } // "eggs x3", "yogurt 170 g": the number and its unit
    if (w !== 'x' && !AFTER.has(w) && !AFTER.has(w.replace(/^ال/, ''))) return true
  }
  const first = hits[0]
  return first.pic !== null && FRONT.has(first.pic)
    && words.slice(0, first.i).some((t) => !/^\d/.test(t.w) && !FRONT_OK.has(t.w) && !NUMBERS.has(t.w))
}
const vetoed = (words: Word[], hits: Hit[]): boolean => unsure(words, hits)
  || words.some((t, i) => !hits.some((h) => i >= h.i && i < h.j) && VETO.some((v) => near(t.w, v)))

const MILKY = new Set(['milk', 'cream', 'creamer', 'laban', 'لبن', 'حليب', 'بلبن'])

function lookUp(name: string): string | null {
  const s = name.replace(/[+&]/g, ' and ')
  const full = splitWords(s)
  const all = findFoods(full)
  const combo = all.find((h) => h.pic === 'chickenrice' || h.pic === 'vermicelli')
  if (combo && !vetoed(full, all)) return combo.pic
  // The food itself comes first: "Chicken, grilled", "Tuna in oil", "Yogurt with honey", "Eggs (large)".
  let words = splitWords(s.split(/,|،|\(|\bwith\b|\bin\b/i)[0])
  if (!words.length) words = full
  if (words.length && words.every((t) => t.w === 'breakfast' || t.w === 'فطار')) return 'breakfast'
  const hits = findFoods(words)
  if (!hits.length || vetoed(words, hits)) return null
  // English puts the food last ("honey chicken"), Arabic first ("فراخ بالعسل").
  const hit = /[\u0600-\u06ff]/.test(name) ? hits[0] : hits[hits.length - 1]
  if (hit.pic && MIXED.has(hit.pic) && hits.some((h) => h.pic !== hit.pic)) return null
  if (hit.pic && !FLAVOURED.has(hit.pic) && hits.some((h) => h.pic !== hit.pic && h.pic && FLAVOUR.has(h.pic))) return null
  if (hit.pic && hits.some((h) => h.pic !== hit.pic && h.pic && MAIN.has(h.pic))) return null
  // The coffee picture is a small black one.
  if (hit.pic === 'coffee' && full.some((t) => MILKY.has(t.w))) return 'latte'
  if (hit.pic === 'eggwhite' && hits.some((h) => h.pic === 'eggs')) return 'eggs'
  if (hit.pic === 'eggs' && full.some((t) => t.w === 'scrambled')) return 'scrambled'
  return hit.pic === 'eggs' && full.some((t) => t.w === 'boiled' || t.w === 'مسلوق') ? 'boiled' : hit.pic
}

const known = new Map<string, string | null>()
/** A food's name -> its picture, or null when not sure. Remembered, so long lists stay fast. */
export function picFor(name: string): string | null {
  let p = known.get(name)
  if (p === undefined) known.set(name, (p = lookUp(name)))
  return p
}

/** Pictures of a round plate (or a flat cake) seen from above: on the New food scale these lie down, the rest stand as they are. */
export const FLAT = new Set('baladi basbousa bechamel boiled breakfast chicken eggs fesikh friedchicken halfchicken kofta kunafa mahshi pancakes pastirma pizza ricecake salmon sausage scrambled shrimp steak strips turkey'.split(' '))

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
water|Water|.85|#bdbcb8`.split('\n').map((l) => { const [key, name, size, color] = l.split('|'); return [key, { name, size: Number(size), color }] }))

/** The food groups on Add food, in order, with the pictures that belong to each (also the picture picker's order). */
export const GROUPS: { id: string; name: string; pics: string[] }[] = [
  ['dairy', 'Dairy & eggs', 'eggs scrambled eggwhite boiled breakfast yogurt cottage cheese creamcheese mozzarella milk'],
  ['meat', 'Meat & fish', 'chicken halfchicken friedchicken strips liver beef steak mince kofta sausage turkey pastirma tuna fish salmon shrimp fesikh'],
  ['carbs', 'Bread & rice', 'baladi toast tortilla feteer rice brownrice vermicelli pasta potato sweetpotato sweetfries corn granola oats pops cerelac ricecake'],
  ['veg', 'Beans, veg & fruit', 'foul taameya hummus lentil molokhia fasolia salad cucumbertomato tomato pepper onion avocado mango banana apple orange strawberries watermelon grapes dates nuts'],
  ['meals', 'Meals', 'koshary mahshi hawawshi shawerma beefshawerma chickenrice kabsa bechamel chickensoup tacobowl katsu pizza burger sandwich tunasandwich turkeysandwich eggsandwich'],
  ['protein', 'Protein', 'bar chunk whey shake strawberryshake jelly'],
  ['snacks', 'Snacks', 'icecream vanillaicecream vanillashake brownie poundcake wafer chocolate cookies croissant donut pancakes basbousa kunafa ricepudding bakerolz puffs chips popcorn spread peanutbutter honey'],
  ['sauces', 'Oils & sauces', 'oil ghee ketchup bbq mayo burgersauce toum soysauce'],
  ['drinks', 'Drinks', 'tea blacktea coffee latte juice lemonwater cola water'],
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
  (a === 'chocolate' && b !== 'chocolate') || (['strawberries', 'peanutbutter', 'banana'].includes(a) && ['yogurt', 'shake', 'bar', 'whey', 'granola', 'jelly'].includes(b))

export function scanFoods(text: string): Dish[] {
  const parts: [number, number, boolean][] = []
  let from = 0
  for (const c of text.matchAll(CUT)) { parts.push([from, c.index, true]); from = c.index + c[0].length }
  parts.push([from, text.length, false])
  const out: Dish[] = []
  const seen: Record<string, number> = {}
  for (const [b, e, closed] of parts) {
    const part = text.slice(b, e)
    const words = splitWords(part)
    const hits = findFoods(words)
    if (hits.length && hits.every((h) => h.pic) && !vetoed(words, hits)) {
      for (const [k, h] of hits.entries()) {
        const next = hits[k + 1]
        if (next?.i === h.j && isTaste(h.pic!, next.pic!)) { next.b = h.b; continue }
        const n = (seen[h.pic!] = (seen[h.pic!] ?? 0) + 1)
        out.push({ key: h.pic! + (n > 1 ? `#${n}` : ''), pic: h.pic, name: PICS[h.pic!].name, b: b + h.b, e: b + h.e })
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
