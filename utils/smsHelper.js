const generateMarathiSMS = ({ type, name, service, bill, paid, balance }) => {
  // balance > 0 matlab Udhaar (Baaki)
  // balance < 0 matlab Advance jama hai
  // balance === 0 matlab Hisab CLEAR hai

  if (type === "WORK") {
    if (balance > 0) {
      return `माऊली ॲग्रो: नमस्कार ${name}, आज ${service} कामाचे बिल रु. ${bill} झाले. तुम्ही रु. ${paid} जमा केले आहेत. एकूण येणे बाकी: रु. ${balance}. धन्यवाद!`;
    } else if (balance === 0) {
      return `माऊली ॲग्रो: नमस्कार ${name}, आज ${service} कामाचे बिल रु. ${bill} पूर्ण जमा झाले आहे. तुमचा हिशोब CLEAR आहे (बाकी: रु. 0). धन्यवाद!`;
    } else {
      return `माऊली ॲग्रो: नमस्कार ${name}, आज ${service} कामाचे बिल रु. ${bill} झाले. तुमच्या ॲडव्हान्समधून वजा होऊन आता रु. ${Math.abs(balance)} ॲडव्हान्स शिल्लक आहे. धन्यवाद!`;
    }
  }

  if (type === "PAYMENT") {
    if (balance > 0) {
      return `माऊली ॲग्रो: नमस्कार ${name}, तुमचे रु. ${paid} जमा झाले आहेत. एकूण येणे बाकी: रु. ${balance}. धन्यवाद!`;
    } else if (balance === 0) {
      return `माऊली ॲग्रो: नमस्कार ${name}, तुमचे रु. ${paid} जमा झाले आहेत. तुमचा सर्व हिशोब पूर्ण (CLEAR) झाला आहे (बाकी: रु. 0). धन्यवाद!`;
    } else {
      return `माऊली ॲग्रो: नमस्कार ${name}, तुमचे रु. ${paid} ॲडव्हान्स जमा झाले आहेत. एकूण ॲडव्हान्स शिल्लक: रु. ${Math.abs(balance)}. धन्यवाद!`;
    }
  }

  if (type === "REMINDER") {
    return `माऊली ॲग्रो: नमस्कार ${name}, तुमच्या ट्रॅक्टर कामाचे रु. ${balance} येणे बाकी आहेत. कृपया लवकरात लवकर जमा करावे ही विनंती. धन्यवाद!`;
  }

  return "";
};

module.exports = { generateMarathiSMS };
