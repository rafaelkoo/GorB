// Built-in foods: everyday and Hong Kong dishes. Per 100 g (or ml) as eaten: kcal, protein, carbs, fat.
// These are rounded typical values, not lab results: home cooking and restaurants vary a lot, so the app
// always calls them approximate and lets you change the amount. Official UK foods load from data/cofid.json when present.
// [id, zh, en, kcal, protein, carbs, fat, portions, other names]
// portions: b bowl · pl plate · pc piece · s slice · c cup · T tablespoon · t teaspoon · sc scoop · can · pk pack · h handful
const RAW = `
rice|白飯|White rice, cooked|130|2.7|28|0.3|b150,b250|米飯 飯 steamed rice
brown_rice|糙米飯|Brown rice, cooked|123|2.7|26|1|b150,b250|
congee|白粥|Plain congee|46|1|10|0.1|b350|粥 rice porridge
fried_rice|炒飯|Egg fried rice|185|5|26|6.5|b250,pl400|揚州炒飯
glutinous|糯米飯|Chinese sticky rice|220|6|32|7.5|b200|
pasta|意粉（煮熟）|Pasta, cooked|157|5.8|31|0.9|b220|spaghetti 意大利粉 通心粉
noodles|麵（煮熟）|Noodles, cooked|138|4.5|25|2.1|b200|麵條 egg noodles
rice_noodles|河粉（煮熟）|Rice noodles, cooked|108|1.8|24|0.2|b200|米粉 vermicelli
udon|烏冬（煮熟）|Udon, cooked|105|2.6|21.6|0.4|pk200|
instant_noodle|即食麵（連湯）|Instant noodles with soup|90|2|12|3.8|b480|公仔麵 出前一丁 ramen
bread_white|白麵包|White bread|265|8|49|3.2|s40|多士 toast 方包
bread_brown|全麥麵包|Wholemeal bread|247|11|41|3.4|s40|brown bread 多士 toast
bagel|貝果|Bagel|260|10|50|1.7|pc90|
wrap|墨西哥餅皮|Tortilla wrap|300|8|50|7.5|pc62|
naan|印度烤餅|Naan|290|9|48|7|pc130|
croissant|牛角包|Croissant|406|8|46|21|pc55|
oats|燕麥（乾）|Oats, dry|380|13|60|7|b50,sc40|porridge 麥片
granola|果仁脆麥片|Granola|460|10|62|18|b50|
cornflakes|粟米片|Corn flakes|378|7|84|0.9|b30|cereal
potato|焓薯仔|Boiled potato|80|1.8|17.5|0.1|pc150|
baked_potato|焗薯|Baked potato|97|2.6|22|0.2|pc200|jacket potato
sweet_potato|焗番薯|Baked sweet potato|90|2|20.7|0.2|pc180|
mash|薯蓉|Mashed potato|105|1.9|15.5|4.2|b200|
chips|薯條|Chips, fries|300|3.6|38|15|b120,b200|fries
roast_potato|烤薯|Roast potatoes|160|2.7|25|5.5|pc50,b200|
corn|粟米|Sweetcorn|96|3.4|19|1.5|pc120|
chicken_breast|雞胸（煮熟）|Chicken breast, cooked|165|31|0|3.6|pc120,pc170|雞胸肉
chicken_thigh|雞髀肉（去皮，煮熟）|Chicken thigh, no skin, cooked|190|25|0|10|pc80|雞腿
chicken_thigh_skin|雞髀（連皮，煮熟）|Chicken thigh with skin, cooked|235|24|0|15.5|pc110|雞腿
chicken_wing|雞翼（煮熟，淨肉）|Chicken wings, cooked, meat only|250|25|1|16.5|pc30|雞翅 wing
roast_chicken|燒雞|Roast chicken|215|26|0|12.5|b150|
turkey|火雞胸（煮熟）|Turkey breast, cooked|145|30|0|2|s30,b120|聖誕 christmas
beef_mince|免治牛肉（煮熟）|Beef mince, cooked|230|25|0|14.5|b120|ground beef 碎牛
beef_mince_lean|瘦免治牛肉 5%（煮熟）|Lean beef mince 5%, cooked|165|27|0|6|b120|
steak|牛扒（煮熟）|Sirloin steak, cooked|230|28|0|13|pc180,pc250|西冷 肉眼 beef
ribeye|肉眼牛扒（煮熟）|Ribeye steak, cooked|285|25|0|20.5|pc220|
beef_slices|肥牛（熟）|Fatty beef slices, cooked|330|20|0|28|b100|火鍋
pork_chop|豬扒（煮熟）|Pork chop, cooked|230|27|0|13|pc120|
pork_loin|瘦豬肉（煮熟）|Lean pork, cooked|170|29|0|5.5|b120|
bacon|煙肉|Bacon, grilled|290|24|0.5|21.5|s25|培根
sausage|香腸（熟）|Pork sausage, cooked|290|14|10|21|pc57|sausages
ham|火腿|Ham|110|18|1.5|3.5|s25|
lamb|羊扒（煮熟）|Lamb chop, cooked|290|25|0|21|pc80|
salmon|三文魚（煮熟）|Salmon, cooked|220|23|0|14|pc130|
salmon_raw|三文魚刺身|Salmon sashimi|205|20|0|13.5|pc15,b100|刺身 sashimi
tuna_can|吞拿魚（罐頭，水浸）|Tuna in water, drained|110|25|0|1|can110|
cod|鱈魚（煮熟）|Cod, cooked|100|23|0|0.9|pc130|white fish 白魚
steamed_fish|蒸魚|Steamed fish with soy|125|19|1.5|4.8|b150|清蒸
prawns|蝦（煮熟）|Prawns, cooked|99|23|0.2|0.6|pc12,b100|shrimp
fish_fingers|魚手指|Fish fingers|215|13|20|9.5|pc28|
egg|雞蛋（焓）|Boiled egg|145|12.6|0.7|10|pc50|蛋 eggs
egg_fried|煎蛋|Fried egg|195|13.5|0.8|15|pc50|
egg_scrambled|炒蛋|Scrambled egg|165|11|1.5|13|b120|滑蛋
egg_white|蛋白|Egg white|50|11|0.7|0.2|pc33|
tofu|豆腐|Tofu|76|8|2|4.5|b150|
tofu_puff|豆卜|Fried tofu puffs|270|18|9|19|pc10|
tempeh|天貝|Tempeh|195|20|8|11|b100|
baked_beans|茄汁豆|Baked beans|80|4.8|13|0.5|can200|
lentils|扁豆（煮熟）|Lentils, cooked|115|9|20|0.4|b200|
chickpeas|鷹嘴豆|Chickpeas, cooked|140|7.5|20|2.6|b120|
edamame|枝豆|Edamame|120|12|9|5|b100|毛豆
whey|乳清蛋白粉|Whey protein powder|400|78|8|6.5|sc30|protein shake 蛋白粉
protein_bar|蛋白棒|Protein bar|360|33|35|12|pc60|
milk|全脂奶|Whole milk|64|3.4|4.7|3.6|c250|牛奶
milk_semi|半脫脂奶|Semi-skimmed milk|47|3.5|4.8|1.7|c250|牛奶
milk_skim|脫脂奶|Skimmed milk|35|3.5|5|0.2|c250|牛奶
soy_milk|豆漿（無糖）|Soya milk, unsweetened|33|3.3|0.6|1.8|c250|
soy_milk_sweet|豆漿（加糖）|Sweet soya milk|50|3|6.5|1.6|c250|維他奶
oat_milk|燕麥奶|Oat milk|46|1|6.7|1.5|c250|
yoghurt_greek|希臘乳酪（全脂）|Greek yoghurt|115|7|5|7.5|b170|yogurt 乳酪
yoghurt_greek0|希臘乳酪（零脂）|Fat-free Greek yoghurt|57|10|4|0.2|b170|yogurt 乳酪
skyr|冰島乳酪|Skyr|63|11|4|0.2|b150|
yoghurt_fruit|水果乳酪|Fruit yoghurt|85|4|13|1.8|pc125|yogurt
cheddar|車打芝士|Cheddar cheese|415|25|0.1|34.5|s25|cheese 芝士
mozzarella|水牛芝士|Mozzarella|250|18|1.5|19.5|b60|cheese
cottage|茅屋芝士|Cottage cheese|90|11|3.5|3.5|b150|
butter|牛油|Butter|745|0.6|0.6|82|t5|
banana|香蕉|Banana|89|1.1|22.8|0.3|pc120|fruit
apple|蘋果|Apple|52|0.3|13.8|0.2|pc150|fruit
orange|橙|Orange|47|0.9|11.8|0.1|pc150|fruit
grapes|提子|Grapes|69|0.7|18|0.2|h80|fruit
strawberry|士多啤梨|Strawberries|33|0.7|7.7|0.3|b120|fruit
blueberry|藍莓|Blueberries|57|0.7|14.5|0.3|h60|fruit
mango|芒果|Mango|60|0.8|15|0.4|b150|fruit
watermelon|西瓜|Watermelon|30|0.6|7.6|0.2|s280|fruit
pineapple|菠蘿|Pineapple|50|0.5|13|0.1|b150|fruit
kiwi|奇異果|Kiwi|61|1.1|14.7|0.5|pc75|fruit
pear|梨|Pear|57|0.4|15|0.1|pc170|fruit
avocado|牛油果|Avocado|160|2|8.5|14.7|pc140|
dates|椰棗|Dates|282|2.5|75|0.4|pc10|
broccoli|西蘭花|Broccoli, cooked|35|2.4|7|0.4|b80|菜
choi_sum|菜心（白灼）|Choi sum, boiled|25|2|3|0.4|b150|青菜 油菜 菜
choi_oil|炒菜（落油）|Stir-fried greens|70|2.3|4|5|b150|青菜 炒青菜
spinach|菠菜（熟）|Spinach, cooked|25|3|3.7|0.3|b100|
carrot|紅蘿蔔|Carrot|38|0.8|9|0.2|pc70|
tomato|番茄|Tomato|18|0.9|3.9|0.2|pc100|
cucumber|青瓜|Cucumber|15|0.7|3.6|0.1|b80|
salad|生菜沙律（冇醬）|Green salad, no dressing|17|1.2|3|0.2|b100|
peas|青豆|Peas, cooked|80|5.4|14|0.4|b80|
green_beans|四季豆|Green beans, cooked|33|1.9|7|0.2|b80|
mushroom|蘑菇|Mushrooms, cooked|28|2.8|4|0.4|b80|
pepper|甜椒|Pepper|28|1|6|0.3|pc150|
onion|洋蔥|Onion|40|1.1|9.3|0.1|pc110|
olive_oil|橄欖油|Olive oil|884|0|0|100|t5,T14|食油 oil 煮食油
veg_oil|煮食油|Cooking oil|884|0|0|100|t5,T14|oil 粟米油
mayo|蛋黃醬|Mayonnaise|700|1|1.5|76|T15|
ketchup|茄汁|Ketchup|105|1.2|25|0.1|T17|
soy_sauce|豉油|Soy sauce|55|8|5|0.1|T16|醬油
oyster_sauce|蠔油|Oyster sauce|90|1.5|20|0.2|T18|
chilli_oil|辣椒油|Chilli oil|720|2|6|76|T14|老乾媽
peanut_butter|花生醬|Peanut butter|600|25|18|49|T16|
jam|果醬|Jam|255|0.3|64|0|T20|
honey|蜜糖|Honey|310|0.3|82|0|T21|
sugar|砂糖|Sugar|390|0|100|0|t4|
almonds|杏仁|Almonds|600|21|9|51|h30|nuts 果仁
cashews|腰果|Cashews|575|18|27|46|h30|nuts 果仁
peanuts|花生|Peanuts|590|26|14|49|h30|nuts 果仁
walnuts|核桃|Walnuts|670|15|8|65|h30|nuts 果仁
crisps|薯片|Crisps|530|6|52|32|pk25,pk40|chips
popcorn|爆谷|Popcorn, salted|480|9|52|25|b30|
choc_milk|牛奶朱古力|Milk chocolate|535|7.5|58|30|pc25,pc45|chocolate
choc_dark|黑朱古力|Dark chocolate 70%|590|8|42|42|pc25|chocolate
biscuit|消化餅|Digestive biscuit|480|7|64|21|pc15|餅乾
cookie|曲奇|Cookie|490|5.5|64|24|pc25,pc60|
cake|蛋糕|Sponge cake with cream|360|4.5|45|18|s90|
cheesecake|芝士蛋糕|Cheesecake|330|5.5|27|22|s110|
doughnut|冬甩|Doughnut|400|6|47|21|pc60|donut
muffin|鬆餅|Muffin|390|5|50|19|pc110|
ice_cream|雪糕|Ice cream|205|3.5|24|11|sc60|
mince_pie|百果餡餅|Mince pie|390|4|58|16|pc60|聖誕 christmas
christmas_pudding|聖誕布甸|Christmas pudding|330|3|60|9|s100|聖誕
coffee_black|黑咖啡|Black coffee|2|0.2|0|0|c250|americano
latte|鮮奶咖啡|Latte|50|3|4.5|2|c350|咖啡 拿鐵
cappuccino|泡沫咖啡|Cappuccino|38|2.4|3.5|1.5|c300|
hot_choc|熱朱古力|Hot chocolate|80|3.5|11|2.5|c300|
cola|可樂|Cola|42|0|10.6|0|can330|coke 汽水
diet_cola|無糖可樂|Diet cola|0.4|0|0|0|can330|coke zero 健怡
orange_juice|橙汁|Orange juice|44|0.7|10|0.1|c200|
sports_drink|運動飲品|Sports drink|26|0|6.3|0|pc500|寶礦力 pocari lucozade
energy_drink|能量飲品|Energy drink|45|0|11|0|can250|red bull monster
beer|啤酒|Beer|43|0.4|3.2|0|can330,c568|lager pint
wine|紅酒|Red wine|85|0.1|2.6|0|c175|酒
spirit|烈酒|Spirits 40%|222|0|0|0|c25|whisky vodka gin
burger|漢堡包|Beef burger in a bun|250|13|22|12|pc220|hamburger
cheeseburger|芝士漢堡|Cheeseburger|265|14|22|13.5|pc120,pc230|mcdonalds 麥當勞 burger
chicken_burger|炸雞漢堡|Fried chicken burger|260|12|26|12|pc200|mcdonalds kfc
nuggets|炸雞塊|Chicken nuggets|270|15|17|16|pc17|麥樂雞
fried_chicken|炸雞|Fried chicken|270|20|9|17|pc120|kfc
pizza|薄餅|Pizza, cheese|265|11|33|10|s105|pepperoni 意大利薄餅
kebab|烤肉卷|Doner kebab|215|12|17|11|pc350|
fish_chips|炸魚薯條|Fish and chips|215|8.5|21|10.5|pl450|fish & chips
sandwich_chicken|雞肉三文治|Chicken sandwich|220|13|24|8|pk180|sandwich meal deal
sandwich_blt|煙肉三文治|BLT sandwich|250|10|24|12.5|pk180|sandwich
sausage_roll|香腸卷|Sausage roll|330|9|24|22|pc100|greggs
sushi|壽司|Sushi|150|6|26|2.3|pc30,pk240|
caesar|凱撒雞肉沙律|Chicken Caesar salad|150|10|5|10|b300|salad
burrito|墨西哥卷|Burrito|185|9|22|6.5|pc400|
curry_chicken|印度雞肉咖喱|Chicken tikka masala|150|11|6|9|b300|curry 咖喱
roast_dinner|英式燒肉餐|Roast dinner|140|10|13|5.5|pl550|sunday roast 聖誕大餐 christmas dinner
shepherds|牧羊人批|Shepherd’s pie|120|7|11|5.5|b350|cottage pie
lasagne|千層麵|Lasagne|145|8|12|7|pc350|
bolognese|肉醬意粉|Spaghetti bolognese|130|7.5|15|4.5|pl400|
carbonara|卡邦尼意粉|Spaghetti carbonara|190|8|20|8.5|pl380|
mac_cheese|芝士通粉|Mac and cheese|175|7.5|18|8|b300|
char_siu|叉燒|Char siu|265|25|13|12.5|b100|燒味 bbq pork
siu_yuk|燒腩仔|Crispy pork belly|400|21|0.5|35|b100|燒肉 燒味
roast_goose|燒鵝|Roast goose|310|25|1|23|b120|燒味
roast_duck|燒鴨|Roast duck|300|22|2|23|b120|燒味 crispy duck
soy_chicken|豉油雞|Soy sauce chicken|210|23|4|11.5|b150|燒味
white_cut_chicken|白切雞|Poached chicken with skin|195|23|0|11.5|b150|海南雞
char_siu_rice|叉燒飯|Char siu rice|180|10|23|5|pl480|燒味飯 碟頭飯
siu_yuk_rice|燒腩飯|Crispy pork rice|225|9|21|11.5|pl480|燒味飯 碟頭飯
hainan_rice|海南雞飯|Hainanese chicken rice|175|10|19|6|pl480|
beef_ho_fun|乾炒牛河|Beef fried ho fun|185|8|21|7.5|pl480|炒河粉
singapore_noodle|星洲炒米|Singapore noodles|175|7|22|6.5|pl420|炒米粉
chow_mein|炒麵|Chow mein|170|7|21|6.5|pl420|豉油皇炒麵
wonton_noodle|雲吞麵|Wonton noodle soup|75|4.7|9|2.2|b550|餛飩
beef_brisket_noodle|牛腩麵|Beef brisket noodles|100|6.5|9|4.2|b600|
fishball_noodle|魚蛋粉|Fish ball noodle soup|65|4|9|1.3|b550|
fish_ball|魚蛋|Fish balls|120|11|11|3|pc15|咖喱魚蛋
wonton|雲吞|Wontons|190|10|18|8.5|pc25|餛飩
dumpling_boiled|水餃|Boiled dumplings|195|8.5|23|7.5|pc22|餃子
dumpling_fried|煎餃|Fried dumplings|240|8.5|25|11.5|pc24|鍋貼 gyoza
siu_mai|燒賣|Siu mai|215|12|13|12.5|pc20|點心 dim sum
har_gow|蝦餃|Har gow|175|9|21|6|pc25|點心 dim sum
cha_siu_bao|叉燒包|Char siu bao|265|8|41|7.5|pc70|點心 dim sum
cheung_fun|腸粉|Cheung fun|130|4.5|20|3.5|pl250|點心 dim sum
spring_roll|春卷|Spring roll|260|6|27|14|pc40|點心
turnip_cake|蘿蔔糕|Turnip cake|170|3.5|20|8.5|pc60|點心
egg_tart|蛋撻|Egg tart|320|6|33|18|pc65|
pineapple_bun|菠蘿包|Pineapple bun|340|8|52|11|pc90|
pineapple_bun_butter|菠蘿油|Pineapple bun with butter|385|7|46|19|pc110|
french_toast_hk|西多士|Hong Kong French toast|330|8|33|18.5|pc180|
milk_tea|港式奶茶|Hong Kong milk tea|55|1.4|7.5|2.2|c300|茶餐廳
yuenyeung|鴛鴦|Coffee with tea|50|1.3|7|2|c300|茶餐廳
lemon_tea|凍檸茶|Iced lemon tea|36|0|9|0|c400|檸檬茶
bubble_tea|珍珠奶茶|Bubble tea|72|0.8|13.5|1.8|c500|波霸 boba
macaroni_soup|火腿通粉|Ham macaroni in soup|55|3|8.5|1|b500|茶餐廳
baked_pork_rice|焗豬扒飯|Baked pork chop rice|175|9|19|7|pl550|茶餐廳
curry_beef|咖喱牛腩|Beef brisket curry|165|11|7|10.5|b300|
sweet_sour_pork|咕嚕肉|Sweet and sour pork|235|9|23|12|b250|
kung_pao|宮保雞丁|Kung pao chicken|165|14|8|8.5|b250|
mapo_tofu|麻婆豆腐|Mapo tofu|120|8|4.5|8|b250|
steamed_egg|蒸水蛋|Steamed egg|70|6|0.8|4.8|b200|
steamed_pork|蒸肉餅|Steamed pork patty|210|16|3|15|b120|
tomato_egg|番茄炒蛋|Tomato and egg|95|5.5|5|6|b250|
hotpot_veg|火鍋菜|Hotpot vegetables|20|1.8|3|0.2|b150|
lunch_meat|午餐肉|Luncheon meat|300|13|3.5|26|s28|spam
lap_cheong|臘腸|Chinese sausage|480|20|15|38|pc45|
zongzi|鹹肉糉|Pork zongzi|215|7|28|8.5|pc200|粽
mooncake|月餅|Mooncake|420|8|50|21|pc180|
ramen|日式拉麵|Ramen|95|5|10|3.8|b650|豚骨拉麵
katsu_curry|吉列豬扒咖喱飯|Katsu curry rice|175|7|22|6.5|pl600|日式咖喱
bibimbap|石鍋拌飯|Bibimbap|130|6.5|17|4|b500|韓式
korean_fried|韓式炸雞|Korean fried chicken|290|17|16|17.5|pc60|
pho|越南牛肉河粉|Beef pho|60|4.5|8|1.1|b650|
pad_thai|泰式炒河粉|Pad Thai|180|8|23|6.5|pl400|
`;
const UNIT = { b: ['bowl', '碗'], pl: ['plate', '碟'], pc: ['piece', '件'], s: ['slice', '片'], c: ['cup/glass', '杯'], T: ['tbsp', '湯匙'], t: ['tsp', '茶匙'], sc: ['scoop', '匙'], can: ['can', '罐'], pk: ['pack', '包'], h: ['handful', '一把'] };
const portions = s => s.split(',').filter(Boolean).map(x => { const m = x.match(/^([a-zA-Z]+)(\d+)$/); return { unit: UNIT[m[1]], g: +m[2] }; });
export const FOODS = RAW.trim().split('\n').map(l => { const [id, zh, en, kcal, p, c, f, por, alias] = l.split('|'); return { id, zh, en, kcal: +kcal, p: +p, c: +c, f: +f, portions: portions(por), hay: `${zh} ${en} ${alias}`.toLowerCase(), also: alias.toLowerCase().split(' ') }; });

// the official UK table, made by tools/cofid.py; loaded only when someone searches
let uk = null;
export async function ukFoods() {
  if (uk) return uk;
  try { const r = await fetch('data/cofid.json'); uk = r.ok ? (await r.json()).foods.map(([id, en, kcal, p, c, f]) => ({ id: `uk_${id}`, zh: en, en, kcal, p, c, f, portions: [], hay: en.toLowerCase(), uk: true })) : []; } catch { return []; }
  return uk;
}
const words = q => q.toLowerCase().trim().split(/\s+/).filter(Boolean);
// short everyday words: the plain food people mean by them comes first
const TOP = { '雞': 'chicken_breast chicken_thigh chicken_thigh_skin', chicken: 'chicken_breast chicken_thigh chicken_thigh_skin', '牛': 'steak beef_mince beef_slices', '牛肉': 'steak beef_mince beef_slices', beef: 'steak beef_mince beef_slices',
  '蛋': 'egg egg_fried', egg: 'egg egg_fried', eggs: 'egg egg_fried', '奶': 'milk_semi milk', '牛奶': 'milk_semi milk', milk: 'milk_semi milk', '魚': 'salmon tuna_can', fish: 'salmon tuna_can', '豬': 'pork_chop', '豬肉': 'pork_chop', pork: 'pork_chop', '咖啡': 'coffee_black latte', coffee: 'coffee_black latte', '飯': 'rice', rice: 'rice', '麵': 'noodles' };
// Latin letters must start a word ("egg" is not in "veggie"); Chinese can match anywhere
const has = (hay, w) => (/^[a-z]/.test(w) ? ` ${hay.replace(/[^a-z0-9]+/g, ' ')}`.includes(` ${w}`) : hay.includes(w));
// best matches first: the name itself, then a name that starts with it, then anything containing every word
export function searchFoods(q, pools, limit = 40) {
  const ws = words(q); if (!ws.length) return [];
  const all = ws.join(' '), out = [], top = (TOP[all] || '').split(' ').filter(Boolean);
  for (const [rank, list] of pools.entries()) for (const x of list) {
    if (!ws.every(w => has(x.hay, w)) && !top.includes(x.id)) continue;
    const zh = x.zh.toLowerCase(), en = x.en.toLowerCase();
    if (top.includes(x.id)) { out.push([top.indexOf(x.id) - 9, x]); continue; }
    out.push([(x.own ? -20 : 0) + (zh === all || en === all || x.also?.includes(all) ? 0 : zh.startsWith(all) || en.startsWith(all) ? 1 : zh.includes(all) || en.includes(all) ? 2 : 3) + rank * 0.5 + Math.min(0.4, Math.min(zh.length * 2, en.length) / 200), x]);
  }
  return out.sort((a, b) => a[0] - b[0]).slice(0, limit).map(x => x[1]);
}
