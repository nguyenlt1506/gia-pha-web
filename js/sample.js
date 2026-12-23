// A small, entirely fictional family (5 generations, 22 people) behind the "Dùng thử với dữ
// liệu mẫu" button, the same as SampleData.kt in the Android app.

import { newMember, newMarriage } from "./model.js";

export const SAMPLE_FAMILY_NAME = "họ Nguyễn (dữ liệu mẫu)";

const GRAVEYARD = "Nghĩa trang dòng họ, làng Phú Lộc";

function year(y) {
  return { day: null, month: null, year: y, lunar: false };
}

function solar(d, m, y) {
  return { day: d, month: m, year: y, lunar: false };
}

function lunar(d, m, y) {
  return { day: d, month: m, year: y, lunar: true };
}

const M = "MALE";
const F = "FEMALE";

/** Fresh copies of the sample people and couples (with new uids each time). */
export function sampleFamily() {
  const rows = [
    // Đời 1
    { id: 1, fullName: "Nguyễn Văn Phúc", otherName: "Cụ Cả Phúc", gender: M, generation: 1,
      birth: year(1890), isDeceased: true, death: lunar(12, 3, 1965),
      birthPlace: "Làng Phú Lộc", burialPlace: GRAVEYARD,
      notes: "Thủy tổ dòng họ Nguyễn ở làng Phú Lộc. Cụ có công khai khẩn ruộng đất và dựng nhà thờ họ." },
    { id: 2, fullName: "Trần Thị Lành", gender: F, generation: 1,
      birth: year(1895), isDeceased: true, death: lunar(8, 10, 1970), burialPlace: GRAVEYARD },
    // Đời 2
    { id: 3, fullName: "Nguyễn Văn Thành", gender: M, generation: 2, birthOrder: 1,
      fatherId: 1, motherId: 2, birth: year(1915), isDeceased: true, death: lunar(20, 7, 1985),
      occupation: "Thầy đồ", burialPlace: GRAVEYARD },
    { id: 4, fullName: "Lê Thị Hoa", gender: F, generation: 2,
      birth: year(1918), isDeceased: true, death: lunar(15, 1, 1995), burialPlace: GRAVEYARD },
    { id: 5, fullName: "Nguyễn Thị Mai", gender: F, generation: 2, birthOrder: 2,
      fatherId: 1, motherId: 2, birth: year(1920), isDeceased: true, death: solar(19, 10, 2001) },
    { id: 6, fullName: "Phạm Văn Tư", gender: M, generation: 2,
      birth: year(1917), isDeceased: true, death: year(1990), birthPlace: "Làng Đông Xá" },
    { id: 7, fullName: "Nguyễn Văn Đức", gender: M, generation: 2, birthOrder: 3,
      fatherId: 1, motherId: 2, birth: year(1925), isDeceased: true, death: lunar(5, 1, 1990),
      burialPlace: GRAVEYARD },
    { id: 8, fullName: "Đỗ Thị Hạnh", gender: F, generation: 2,
      birth: year(1930), isDeceased: true, death: solar(26, 11, 2010) },
    // Đời 3
    { id: 9, fullName: "Nguyễn Văn Hùng", gender: M, generation: 3, birthOrder: 1,
      fatherId: 3, motherId: 4, birth: solar(12, 5, 1940), isDeceased: true, death: solar(2, 2, 2015),
      occupation: "Bác sĩ" },
    { id: 10, fullName: "Vũ Thị Lan", gender: F, generation: 3, birth: year(1945), address: "Làng Phú Lộc" },
    { id: 11, fullName: "Nguyễn Thị Hương", gender: F, generation: 3, birthOrder: 2,
      fatherId: 3, motherId: 4, birth: year(1943), address: "TP. Hà Nội" },
    { id: 12, fullName: "Nguyễn Văn Minh", gender: M, generation: 3, birthOrder: 1,
      fatherId: 7, motherId: 8, birth: lunar(3, 8, 1950),
      occupation: "Kỹ sư (đã nghỉ hưu)", address: "TP. Hồ Chí Minh" },
    { id: 13, fullName: "Hoàng Thị Thu", gender: F, generation: 3, birth: year(1955) },
    { id: 14, fullName: "Nguyễn Văn Tuấn", gender: M, generation: 3, birthOrder: 2,
      fatherId: 7, motherId: 8, birth: year(1955), address: "Làng Phú Lộc" },
    // Đời 4
    { id: 15, fullName: "Nguyễn Văn Nam", gender: M, generation: 4, birthOrder: 1,
      fatherId: 9, motherId: 10, birth: solar(9, 3, 1968), occupation: "Giáo viên",
      address: "Làng Phú Lộc", notes: "Trưởng họ hiện nay, trông nom nhà thờ họ." },
    { id: 16, fullName: "Bùi Thị Ngọc", gender: F, generation: 4, birth: year(1972) },
    { id: 17, fullName: "Nguyễn Thị Thảo", gender: F, generation: 4, birthOrder: 2,
      fatherId: 9, motherId: 10, birth: year(1972) },
    { id: 18, fullName: "Nguyễn Đức Anh", gender: M, generation: 4, birthOrder: 1,
      fatherId: 12, motherId: 13, birth: year(1980) },
    { id: 19, fullName: "Nguyễn Thị Linh", gender: F, generation: 4, birthOrder: 2,
      fatherId: 12, motherId: 13, birth: year(1983) },
    // Đời 5
    { id: 20, fullName: "Nguyễn Minh Khôi", gender: M, generation: 5, birthOrder: 1,
      fatherId: 15, motherId: 16, birth: solar(15, 8, 2000) },
    { id: 21, fullName: "Nguyễn Gia Bảo", gender: M, generation: 5, birthOrder: 2,
      fatherId: 15, motherId: 16, birth: year(2005) },
    { id: 22, fullName: "Nguyễn Ngọc Diệp", gender: F, generation: 5, birthOrder: 1,
      fatherId: 18, birth: year(2010) },
  ];
  const couples = [[1, 2], [3, 4], [6, 5], [7, 8], [9, 10], [12, 13], [15, 16]];
  return {
    members: rows.map(newMember),
    marriages: couples.map(function (c) { return newMarriage(c[0], c[1]); }),
  };
}
