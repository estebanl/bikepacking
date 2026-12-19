// GLTFLoader normalizes Blender object names and retains numbered duplicates.
export const obstacles = {
  Hoods: /^Hood\d*$/,
  Levers: /^(Apex_lever|Brake_Levers|Lever_clamp_)/,
  Grips: /^Grips$/,
  'Brake hose': /^Brake_hose_/,
  Bars: /^(Handlebar_|Bar_tops|Wrapped_drop|Tape_edge|Bar_plug_)/,
  'Front tire': /^Front_Tyre_/
}
