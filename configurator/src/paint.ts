// Official Santa Cruz swatch and licensed decal sRGB approximations. Cherry keeps the GLB's original materials.
export const finishes = [
  {id:'cherry',name:'Gloss Tart Cherry',years:'2027',frame:'#610f0b',ink:'#c8002d',sheen:'gloss'},
  {id:'charcoal',name:'Matte Charcoal',years:'2027',frame:'#2e2e2e',ink:'#e6daa1',sheen:'matte'},
  {id:'light-teal',name:'Gloss Light Teal',years:'2026',frame:'#99c3b2',ink:'#181c1a',sheen:'gloss'},
  {id:'fog',name:'Gloss Fog',years:'2026',frame:'#d4d2c2',ink:'#f1eea4',sheen:'gloss'},
  {id:'dark-teal',name:'Gloss Dark Teal',years:'2025',frame:'#003b4b',ink:'#ff40b4',sheen:'gloss'},
  {id:'carbon',name:'Matte Carbon',years:'2025',frame:'#3d3935',ink:'#141517',sheen:'matte'},
  {id:'spring',name:'Gloss Spring Green',years:'2024',frame:'#b5ea0e',ink:'#f5f6f3',sheen:'gloss'},
  {id:'silver',name:'Matte Silver',years:'2024',frame:'#c0bfc0',ink:'#db0434',sheen:'matte'},
  {id:'seafoam',name:'Matte Sea Foam',years:'2023',frame:'#c4de96',ink:'#4e7cdd',sheen:'matte'},
  {id:'matter',name:'Matte Dark Matter',years:'2022–23',frame:'#2b2c2e',ink:'#f67d70',sheen:'matte'},
  {id:'sockeye',name:'Sockeye Salmon',years:'2022',frame:'#ec7663',ink:'#4e7cdd',sheen:'gloss'},
  {id:'aqua',name:'Gloss Aqua',years:'2020–21',frame:'#5592a1',ink:'#d9a520',sheen:'gloss'},
  {id:'aquarius',name:'Gloss Carbon / Aquarius Green',years:'2020–21',frame:'#212729',ink:'#416c77',sheen:'gloss'},
  {id:'sunset',name:'Sunset / Eggplant',years:'2018–19',frame:'#c96128',ink:'#522a44',sheen:'gloss'},
  {id:'carbon-fog',name:'Matte Carbon / Fog',years:'2018–19',frame:'#272829',ink:'#8e928f',sheen:'matte'},
  {id:'green',name:'Gloss Green / Black',years:'2013 XC',frame:'#62bc34',ink:'#181918',sheen:'gloss'},
  {id:'carbon-silver',name:'Matte Carbon / Silver',years:'2010–13 XC',frame:'#303134',ink:'#dddeda',sheen:'matte'},
  {id:'red',name:'Gloss Red',years:'2010 XC',frame:'#c31c22',ink:'#ffffff',sheen:'gloss'},
  {id:'carbon-blue',name:'Matte Carbon / Blue',years:'2010 XC',frame:'#28292d',ink:'#479ee7',sheen:'matte'},
  {id:'citrus',name:'Anodized Citrus',years:'2003 Classic',frame:'#dba52c',ink:'#292a27',sheen:'anodized'},
] as const
export type Paint=typeof finishes[number]['id']
export function finishFor(id?:Paint){
  return finishes.find(f=>f.id===id)??finishes[0]
}
