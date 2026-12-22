import {pack,divide} from './catalog'

const zip={category:'Bags',variant:'Strap mount',url:'https://www.tailfin.cc/ca/product/top-tube-cockpit/top-tube-bag/'}
const arkel={category:'Bags',url:'https://arkel.ca/collections/bikepacking/products/water-resistant-frame-bag'}
const bottle={category:'Hydration',variant:'Generic · Standard cage position',url:null}
const raised={...bottle,variant:'Generic · Raised cage position'}
const accessory={category:'Bags',variant:'Generic · Requires Divide · Estimated dry mass',url:null}
export const details={
  SeatBag:{category:'Bags',variant:'Generic · Saddle rails · Estimated dry mass',url:null},
  PanLeft:accessory,PanRight:accessory,RackTop:accessory,
  Zip08:zip, Zip11:zip,
  Half:{category:'Bags',variant:'With straps',url:'https://www.tailfin.cc/ca/product/frame-bags/half-frame-bag/'},
  Arkel25:{...arkel,variant:'Small · 413 × 152 mm'},
  Arkel4:{...arkel,variant:'Medium · 476 × 190 mm'},
  Arkel5:{...arkel,variant:'Large · 520 × 235 mm'},
  Roll:{category:'Bags',variant:'Small · 448 mm',url:'https://www.tailfin.cc/ca/product/bar-systems/bar-cage/'},
  Pack9:{category:'Bags',variant:'Straps and spacers · 400 mm',url:'https://downloads.ortlieb.com/datasheet/en/handlebar_pack.pdf'},
  PackQR:{category:'Bags',variant:'Bar-Lock · 320 mm',url:'https://downloads.ortlieb.com/datasheet/en/handlebar_pack_qr.pdf'},
  Compact:{category:'Bags',variant:'Generic · Estimated dry mass',url:null},
  Bottle:bottle, Short:bottle, Raised:raised, ShortRaised:raised,
  Rear:{category:'Bags',variant:pack.currentName+' · '+pack.variant,url:pack.url},
  Divide:{category:'Racks',variant:'Axle Fit Kit · Bags sold separately',url:divide.url}
}
