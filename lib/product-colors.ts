import type { CSSProperties } from 'react';

export interface NamedProductColor { nameEn: string; nameAr: string; hex: string; aliases: string[]; }

export const PRODUCT_COLORS: NamedProductColor[] = [
  { nameEn: 'Black', nameAr: 'أسود', hex: '#171717', aliases: ['noir', 'jet black', 'classic noir', 'كلاسيك اسود'] },
  { nameEn: 'White', nameAr: 'أبيض', hex: '#FFFFFF', aliases: ['pure white', 'snow white'] },
  { nameEn: 'Off white', nameAr: 'أوف وايت', hex: '#F5F2E9', aliases: ['offwhite', 'اوف وايت'] },
  { nameEn: 'Ivory', nameAr: 'عاجي', hex: '#F5F0DF', aliases: ['ايفوري', 'ايفورى'] },
  { nameEn: 'Cream', nameAr: 'كريمي', hex: '#EFE3C7', aliases: ['creme', 'كريم', 'سكري'] },
  { nameEn: 'Beige', nameAr: 'بيج', hex: '#D8C5A5', aliases: ['nude', 'نيود'] },
  { nameEn: 'Camel', nameAr: 'جملي', hex: '#BE8F60', aliases: ['camel brown', 'كاميل'] },
  { nameEn: 'Tan', nameAr: 'هافان', hex: '#C49A6C', aliases: ['light tan', 'هافان فاتح'] },
  { nameEn: 'Caramel', nameAr: 'كراميل', hex: '#B87B45', aliases: ['caramel brown'] },
  { nameEn: 'Cognac', nameAr: 'كونياك', hex: '#9A542F', aliases: ['cognac gold', 'بني كونياك'] },
  { nameEn: 'Brown', nameAr: 'بني', hex: '#79513A', aliases: ['بنى'] },
  { nameEn: 'Dark brown', nameAr: 'بني غامق', hex: '#493024', aliases: ['chocolate', 'chocolate brown', 'dark chocolate', 'بني داكن', 'شوكولاتة', 'بني شوكولاتة'] },
  { nameEn: 'Light brown', nameAr: 'بني فاتح', hex: '#B48A68', aliases: [] },
  { nameEn: 'Taupe', nameAr: 'تاوب', hex: '#9B8A7A', aliases: ['موكا فاتح', 'طوبي رمادي'] },
  { nameEn: 'Grey', nameAr: 'رمادي', hex: '#999999', aliases: ['gray', 'رصاصي'] },
  { nameEn: 'Light grey', nameAr: 'رمادي فاتح', hex: '#CACACA', aliases: ['light gray', 'رصاصي فاتح'] },
  { nameEn: 'Charcoal', nameAr: 'رمادي غامق', hex: '#44464A', aliases: ['dark grey', 'dark gray', 'فحمي', 'رصاصي غامق'] },
  { nameEn: 'Silver', nameAr: 'فضي', hex: '#C3C6CC', aliases: ['metallic silver', 'فضى', 'سيلفر'] },
  { nameEn: 'Gold', nameAr: 'ذهبي', hex: '#C9A55C', aliases: ['golden', 'metallic gold', 'دهبي', 'دهبى', 'جولد'] },
  { nameEn: 'Rose gold', nameAr: 'روز جولد', hex: '#BD8D8D', aliases: ['rose-gold', 'ذهبي وردي'] },
  { nameEn: 'Red', nameAr: 'أحمر', hex: '#BA2D35', aliases: ['classic red'] },
  { nameEn: 'Burgundy', nameAr: 'نبيتي', hex: '#70283E', aliases: ['wine', 'oxblood', 'maroon', 'عنابي', 'خمري', 'نبيتى', 'بورجوندي', 'احمر غامق', 'احمر داكن'] },
  { nameEn: 'Pink', nameAr: 'وردي', hex: '#D99AAF', aliases: ['بمبي', 'بمبى', 'بينك'] },
  { nameEn: 'Blush', nameAr: 'وردي فاتح', hex: '#E7BDC9', aliases: ['blush pink', 'light pink', 'powder pink', 'rose poudré', 'بودر', 'وردي بودر', 'روز فاتح'] },
  { nameEn: 'Dusty rose', nameAr: 'روز', hex: '#B77F91', aliases: ['rose', 'dusty pink', 'وردي ترابي'] },
  { nameEn: 'Fuchsia', nameAr: 'فوشيا', hex: '#BF3B7B', aliases: ['hot pink', 'fuschia', 'فوشي', 'فوشيا غامق'] },
  { nameEn: 'Purple', nameAr: 'بنفسجي', hex: '#80568E', aliases: ['violet', 'موف', 'بنفسجى'] },
  { nameEn: 'Lavender', nameAr: 'لافندر', hex: '#B6A0CF', aliases: ['lilac', 'ليلكي', 'موف فاتح', 'بنفسجي فاتح'] },
  { nameEn: 'Blue', nameAr: 'أزرق', hex: '#4774AB', aliases: [] },
  { nameEn: 'Navy', nameAr: 'كحلي', hex: '#20364F', aliases: ['navy blue', 'midnight navy', 'classic royal navy', 'dark blue', 'كحلى', 'ازرق غامق', 'ازرق داكن'] },
  { nameEn: 'Royal blue', nameAr: 'أزرق ملكي', hex: '#3154A3', aliases: ['cobalt', 'كوبالت'] },
  { nameEn: 'Sky blue', nameAr: 'سماوي', hex: '#A1C5DE', aliases: ['baby blue', 'light blue', 'لبني', 'لبنى', 'ازرق فاتح', 'سماوى'] },
  { nameEn: 'Teal', nameAr: 'بترولي', hex: '#376E74', aliases: ['petrol', 'petrol blue', 'بترولى', 'تركواز غامق'] },
  { nameEn: 'Turquoise', nameAr: 'تركواز', hex: '#68B8BC', aliases: ['aqua', 'فيروزي'] },
  { nameEn: 'Green', nameAr: 'أخضر', hex: '#537E5D', aliases: [] },
  { nameEn: 'Dark green', nameAr: 'أخضر غامق', hex: '#294D3A', aliases: ['forest green', 'bottle green', 'اخضر داكن'] },
  { nameEn: 'Olive', nameAr: 'زيتي', hex: '#74794E', aliases: ['olive green', 'زيتوني', 'زيتى'] },
  { nameEn: 'Khaki', nameAr: 'كاكي', hex: '#9A956F', aliases: ['كاكى'] },
  { nameEn: 'Sage', nameAr: 'سيج', hex: '#A1B19B', aliases: ['sage green', 'اخضر هادئ'] },
  { nameEn: 'Mint', nameAr: 'نعناعي', hex: '#ABD1BE', aliases: ['mint green', 'منت', 'اخضر نعناعي', 'اخضر فاتح'] },
  { nameEn: 'Yellow', nameAr: 'أصفر', hex: '#E6C75C', aliases: [] },
  { nameEn: 'Mustard', nameAr: 'مسطردة', hex: '#B89831', aliases: ['mustard yellow', 'مستردة', 'خردلي'] },
  { nameEn: 'Orange', nameAr: 'برتقالي', hex: '#D78C51', aliases: ['اورانج', 'برتقالي فاتح'] },
  { nameEn: 'Coral', nameAr: 'مرجاني', hex: '#D68D83', aliases: ['كورال'] },
  { nameEn: 'Stone', nameAr: 'حجري', hex: '#B5AA9C', aliases: ['stone grey', 'حجري فاتح'] },
  { nameEn: 'Greige', nameAr: 'جريج', hex: '#B7A99A', aliases: ['gray beige', 'رمادي بيج'] },
  { nameEn: 'Sand', nameAr: 'رملي', hex: '#D6BE96', aliases: ['sandy beige', 'لون الرمل'] },
  { nameEn: 'Mocha', nameAr: 'موكا', hex: '#8B6B5A', aliases: ['mocha brown', 'بني موكا'] },
  { nameEn: 'Espresso', nameAr: 'إسبريسو', hex: '#3B2924', aliases: ['espresso brown', 'بني إسبريسو'] },
  { nameEn: 'Coffee', nameAr: 'قهوة', hex: '#6F4E37', aliases: ['coffee brown', 'بني قهوة'] },
  { nameEn: 'Chestnut', nameAr: 'كستنائي', hex: '#954535', aliases: ['chestnut brown', 'بني كستنائي'] },
  { nameEn: 'Mahogany', nameAr: 'ماهوجني', hex: '#6B2638', aliases: ['mahogany red', 'أحمر ماهوجني'] },
  { nameEn: 'Bronze', nameAr: 'برونزي', hex: '#A87948', aliases: ['metallic bronze', 'برونز'] },
  { nameEn: 'Copper', nameAr: 'نحاسي', hex: '#B8734F', aliases: ['metallic copper', 'نحاس'] },
  { nameEn: 'Champagne', nameAr: 'شامبانيا', hex: '#E4D0A5', aliases: ['champagne beige', 'ذهبي فاتح'] },
  { nameEn: 'Platinum', nameAr: 'بلاتيني', hex: '#D5D0C8', aliases: ['platinum grey', 'بلاتين'] },
  { nameEn: 'Pewter', nameAr: 'بيوتر', hex: '#8B8985', aliases: ['pewter grey', 'رمادي معدني'] },
  { nameEn: 'Cherry', nameAr: 'كرزي', hex: '#9E1B32', aliases: ['cherry red', 'أحمر كرزي'] },
  { nameEn: 'Brick red', nameAr: 'أحمر آجري', hex: '#A4473D', aliases: ['brick', 'آجري'] },
  { nameEn: 'Rust', nameAr: 'صدئ', hex: '#B65E3C', aliases: ['rust orange', 'برتقالي محروق'] },
  { nameEn: 'Mauve', nameAr: 'موف ترابي', hex: '#A77B82', aliases: ['dusty mauve', 'ليلكي ترابي'] },
  { nameEn: 'Magenta', nameAr: 'ماجنتا', hex: '#A83272', aliases: ['deep magenta', 'أرجواني فاقع'] },
  { nameEn: 'Plum', nameAr: 'برقوقي', hex: '#673147', aliases: ['plum purple', 'بنفسجي برقوقي'] },
  { nameEn: 'Periwinkle', nameAr: 'أزرق بنفسجي فاتح', hex: '#8997D4', aliases: ['periwinkle blue', 'أزرق لافندر'] },
  { nameEn: 'Denim', nameAr: 'دنيم', hex: '#41658A', aliases: ['denim blue', 'أزرق جينز'] },
  { nameEn: 'Ice blue', nameAr: 'أزرق ثلجي', hex: '#D7E8F0', aliases: ['ice blue grey', 'ثلجي'] },
  { nameEn: 'Emerald', nameAr: 'زمردي', hex: '#087F5B', aliases: ['emerald green', 'أخضر زمردي'] },
  { nameEn: 'Lime', nameAr: 'ليموني', hex: '#A7B83A', aliases: ['lime green', 'أخضر ليموني'] },
  { nameEn: 'Peach', nameAr: 'خوخي', hex: '#F2B69A', aliases: ['peach pink', 'خوخي فاتح'] },
  { nameEn: 'Apricot', nameAr: 'مشمشي', hex: '#E9A06B', aliases: ['apricot orange', 'مشمش'] },
  { nameEn: 'Tiger print', nameAr: 'تايجر', hex: '#D6A15F', aliases: ['tiger', 'tiger pattern', 'نقشة تايجر', 'نقشة النمر'] },
];

function normalizeColorName(value: string) {
  return value.normalize('NFKD').toLowerCase().replace(/[\u0300-\u036f\u064b-\u065f\u0670\u0640]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/[\s_-]+/g, '').trim();
}

const aliases = new Map(PRODUCT_COLORS.flatMap((color) => [color.nameEn, color.nameAr, ...color.aliases].map((name) => [normalizeColorName(name), color] as const)));

export function detectProductColor(name: string): NamedProductColor | undefined {
  return aliases.get(normalizeColorName(name));
}

export function productColorSwatchStyle(name: string, hex: string): CSSProperties {
  const color = detectProductColor(name);
  if (color?.nameEn === 'Tiger print') {
    return {
      backgroundColor: hex || color.hex,
      backgroundImage: 'repeating-linear-gradient(125deg, #38251d 0 2px, transparent 2px 7px, #38251d 7px 9px, transparent 9px 14px)',
    };
  }
  return { backgroundColor: hex };
}
