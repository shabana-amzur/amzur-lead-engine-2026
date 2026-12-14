// India as job boards write it: the country, its tech cities and their states.
// Shared by the India presence check (lib/indiaPresence.js) and the job board
// reader (lib/jobBoard.js). CommonJS so scripts and tests can use it.
const INDIA_PLACE =
  /\b(india|bengaluru|benguluru|bangalore|hyderabad|pune|chennai|mumbai|gurgaon|gurugram|noida|new delhi|delhi|kolkata|ahmedabad|kochi|cochin|trivandrum|thiruvananthapuram|coimbatore|jaipur|chandigarh|mohali|indore|vadodara|nagpur|visakhapatnam|bhubaneswar|mysore|mysuru|karnataka|telangana|maharashtra|tamil nadu|kerala|haryana)\b/i;

module.exports = { INDIA_PLACE };
