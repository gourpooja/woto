/* WOTO master data (JSON shaped). Edit these lists to suit the division.
   Kept as .js so that it also loads when index.html is opened by double-click. */
window.WOTO_MASTERS = {
  "departments": ["Civil", "Mechanical", "Electrical", "S&T", "TRD", "Others"],
  "units": ["Nos", "Set", "Pair", "Lot", "Metre", "Sq.m", "Cu.m", "Kg", "Litre", "Job", "LS"],
  "depots": ["SBC", "SMVB", "YPR", "SGT", "BAND", "SBC-HQ"],
  "users": [],
  "planHeads": ["PH-16 Traffic Facilities", "PH-17 Computerisation", "PH-29 Level Crossings", "PH-30 ROB / RUB", "PH-31 Track Renewals", "PH-32 Bridge Works", "PH-33 S&T Works", "PH-36 Other Electrical Works", "PH-37 Traction Distribution", "PH-41 Machinery & Plant", "PH-42 Workshops", "PH-51 Staff Quarters", "PH-52 Staff Amenities", "PH-53 Passenger Amenities", "PH-64 Other Specified Works", "PH-65 Training / HRD"],
  "allocations": ["Capital", "DRF", "DF", "RRSK", "OLWR", "Others"],
  "workTypes": ["New Work", "Replacement", "Addition / Alteration", "Upgradation"],
  "proposalStatuses": ["Draft", "Created", "Under Admin Approval", "Under Finance Concurrence", "Awaiting Sanction", "Sanctioned", "Not Sanctioned"],
  "editableProposalStatuses": ["Draft", "Created"],
  "pid": { "example": "14.01.42.17.6.50.001", "pattern": "^\\d{2}\\.\\d{2}\\.\\d{2}\\.\\d{2}\\.\\d\\.\\d{2}\\.\\d{3}$" },
  "de": {
    "signatories": ["JE/DRG/SBC", "SSE/DRG/SBC", "Sr.DME/SBC"],
    "signLayout": "steps",
    "order": ["Civil", "Electrical", "Mechanical", "S&T", "TRD", "Others"],
    "charges": {
      "Civil": { "contingency": 1, "lines": [ { "name": "D&G Charges", "rate": 4.761 }, { "name": "Environment related Works", "rate": 0 }, { "name": "Security Charges", "rate": 0 }, { "name": "Sports and Development Charges", "rate": 0.1 } ] },
      "Electrical": { "contingency": 1, "lines": [ { "name": "General Charges (7.14% less 10%)", "rate": 6.426 }, { "name": "Environment related Works", "rate": 0 }, { "name": "Security Charges", "rate": 0 }, { "name": "Sports Development Charges", "rate": 0.1 } ] },
      "Mechanical": { "contingency": 1, "lines": [ { "name": "D&G Charges @ 4.93% -10% reduction =", "rate": 4.437 }, { "name": "Environment related Works", "rate": 0.5 }, { "name": "Security Charges", "rate": 0 }, { "name": "Sports Development Fee", "rate": 0.1 } ] },
      "S&T": { "contingency": 1, "lines": [ { "name": "Departmental Charges", "rate": 10.05 }, { "name": "10% Cut on Departmental Charges (Estt. Portion) as per RB Ltr. No. 2018/E&R/3(2)/1 dtd. 04.03.2020", "rate": -10, "basis": "prev" }, { "name": "Environment related Works", "rate": 0 }, { "name": "Security Charges", "rate": 0 }, { "name": "Sports Development Fee", "rate": 0.1 } ] },
      "TRD": { "contingency": 1, "lines": [ { "name": "D&G Charges", "rate": 0 }, { "name": "Environment related Works", "rate": 0 }, { "name": "Security Charges", "rate": 0 }, { "name": "Sports Development Fee", "rate": 0.1 } ] }
    }
  },
  "letter": { "office": "South Western Railway, Bengaluru Division", "signatory": "For Sr.DME / SBC" },
  "authLetter": {
    "to": "Sr.DME / SBC",
    "subject": "Authorisation of new works requisition(s).",
    "intro": "The following new works are required at this depot. They are authorised and forwarded for further processing.",
    "headerSpaceMM": 45
  },
  "gd": {
    "branch": "MECHANICAL BRANCH",
    "itemNo": "LSWP/",
    "provision": "1",
    "authority": "Senior Divisional Mechanical Engineer\nSouthwestern Railway, Bangalore-23",
    "finance": "Senior Divisional Finance Manager\nSouthwestern Railway, Bangalore-23"
  },
  "limits": { "name": 50, "description": 150, "specWords": 50, "justWords": 250, "gdJustWords": 300, "fileMB": 5, "signedMB": 15 },
  "ageing": { "amberDays": 30, "redDays": 90 },
  "freshAuthOnChange": true,
  "pin": { "default": "1234", "maxTries": 5, "lockSeconds": 60 }
};
