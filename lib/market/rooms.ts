// The rooms a stone can be tried in (components/market/Room.tsx). Modelled and rendered for Sankhya OS; pictures in public/market/rooms.
// h: for each stone surface, the map from the picture (0–1, y down) to slabs (1 = one slab of 10 × 6 ft), worked out from the camera.
export type RoomKey = "kitchen" | "living" | "bath";
type M3 = [number, number, number, number, number, number, number, number, number];
export const ROOMS: Record<RoomKey, { label: string; what: string; h: Partial<Record<1 | 2 | 3, M3>>; /** slabs stood on end */ stood?: boolean; /** dark line between slabs, 0–1 */ joint: number }> = {
  kitchen: { label: "Kitchen", what: "on the island and the wall behind the hob", joint: 0.5, h: { 2: [0.712061, -0.00882758, -0.270711, 0.0614584, -0.570793, 0.227403, 0.13578, -0.0214414, 0.139343], 1: [0.130666, 0.50894, -0.281338, 0.123413, -0.617133, 0.301691, 2.90526e-09, 0.381049, -0.111602], 3: [-0.238768, 0.0831384, 0.217366, 0.672803, 0.00984737, -0.431578, -0.348191, -0.0190344, 0.358065] } },
  living: { label: "Living room", what: "laid as large slabs on the floor", joint: 0.9, h: { 1: [0.334177, 0.590207, -0.337819, -0.065948, -0.0836472, 0.437719, -2.50824e-08, 0.447265, -0.151229] } },
  bath: { label: "Bathroom", what: "opened like a book behind the bath", stood: true, joint: 0.7, h: { 1: [0.787106, 0.000235911, -0.398829, 0.0103421, -0.311969, 0.249511, 0.0213791, -0.0115335, 0.247229], 2: [0.273874, 0.5929, -0.403404, 0.0299754, 0.481424, 0.135651, -1.0882e-08, 0.367871, -0.155983] } },
};
