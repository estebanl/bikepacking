// Approximate sRGB frame and lettering colours. Cherry keeps the GLB's original materials.
export const finishes = [
  {id:'cherry',name:'Gloss Tart Cherry',years:'2027',frame:'#951d21',ink:'#ef4832'},
  {id:'charcoal',name:'Matte Charcoal',years:'2027',frame:'#393b40',ink:'#aaaeb3'},
  {id:'light-teal',name:'Gloss Light Teal',years:'2026',frame:'#83c8c3',ink:'#123d41'},
  {id:'fog',name:'Gloss Fog',years:'2026',frame:'#c4c5be',ink:'#363933'},
  {id:'dark-teal',name:'Gloss Dark Teal',years:'2025',frame:'#094749',ink:'#80d6c4'},
  {id:'carbon',name:'Matte Carbon',years:'2025',frame:'#242428',ink:'#b9bcbf'},
  {id:'spring',name:'Gloss Spring Green',years:'2024',frame:'#b2da40',ink:'#22251b'},
  {id:'silver',name:'Matte Silver',years:'2024',frame:'#a9aeb2',ink:'#c63221'},
  {id:'seafoam',name:'Matte Sea Foam',years:'2023',frame:'#9ad9ba',ink:'#15468a'},
  {id:'matter',name:'Matte Dark Matter',years:'2022–23',frame:'#342e39',ink:'#f67d70'},
  {id:'sockeye',name:'Sockeye Sal',years:'2022',frame:'#ec7663',ink:'#183c76'},
  {id:'aqua',name:'Gloss Aqua',years:'2020–21',frame:'#00aab7',ink:'#ffea57'},
  {id:'aquarius',name:'Gloss Carbon / Aquarius',years:'2020–21',frame:'#212729',ink:'#18dfb5'},
  {id:'sunrise',name:'Sunrise',years:'2018–19',frame:'#fa512b',ink:'#29262a'},
  {id:'carbon-sunrise',name:'Matte Carbon / Sunrise',years:'2018–19',frame:'#272829',ink:'#ff562e'},
  {id:'green',name:'Gloss Green / Black',years:'2013 XC',frame:'#62bc34',ink:'#181918'},
  {id:'carbon-silver',name:'Matte Carbon / Silver',years:'2010–13 XC',frame:'#303134',ink:'#dddeda'},
  {id:'red',name:'Gloss Red',years:'2010 XC',frame:'#c31c22',ink:'#ffffff'},
  {id:'carbon-blue',name:'Matte Carbon / Blue',years:'2010 XC',frame:'#28292d',ink:'#479ee7'},
  {id:'citrus',name:'Anodized Citrus',years:'2003 Classic',frame:'#dba52c',ink:'#292a27'},
] as const
export type Paint=typeof finishes[number]['id']
export function finishFor(id?:Paint){
  return finishes.find(f=>f.id===id)??finishes[0]
}
