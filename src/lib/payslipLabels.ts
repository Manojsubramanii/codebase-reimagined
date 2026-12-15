export type Lang = "en" | "ta";

export const LABELS: Record<Lang, Record<string, string>> = {
  en: {
    title: "Payslip", month: "Month", employee: "Employee", role: "Role", phone: "Phone",
    joining: "Joining date", salaryType: "Salary type", base: "Base salary",
    eligible: "Eligible", pf: "PF", leave: "Leave", full: "Full", half: "Half",
    advances: "Advances", emergency: "Emergency repayment", net: "Net salary",
    paid: "Paid", paidOn: "Paid on", empSign: "Employee signature", ownerSign: "Employer signature",
  },
  ta: {
    title: "சம்பளச் சீட்டு", month: "மாதம்", employee: "பணியாளர்", role: "பதவி", phone: "தொலைபேசி",
    joining: "சேர்ந்த தேதி", salaryType: "சம்பள வகை", base: "அடிப்படை சம்பளம்",
    eligible: "தகுதியான சம்பளம்", pf: "பிடித்தம்", leave: "விடுப்பு", full: "முழு", half: "அரை",
    advances: "முன்பணம்", emergency: "அவசரக் கடன் திருப்பம்", net: "நிகர சம்பளம்",
    paid: "வழங்கப்பட்டது", paidOn: "வழங்கிய தேதி", empSign: "பணியாளர் கையொப்பம்", ownerSign: "உரிமையாளர் கையொப்பம்",
  },
};