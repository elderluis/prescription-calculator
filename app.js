const express = require("express");
const path = require("path");

const app = express();
const PORT = 3000;

app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "views"));

app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, "public")));

app.get("/", (req, res) => {
  res.render("index");
});

// ---------------------------------------------------------
// Returns the correct daily dosage based on the
// prescription type and the current day.
// ---------------------------------------------------------
function getDailyDose(
  dayNumber,
  prescriptionType,
  initialDose,
  changeAmount,
  changeEvery
) {

  // Stabilisation prescriptions always use the same dosage.
  if (prescriptionType === "stabilisation") {
    return initialDose;
  }

  // Calculate how many dosage changes should have occurred.
  const numberOfChanges = Math.floor(dayNumber / changeEvery);
  const doseChange = numberOfChanges * changeAmount;

  // Increase the dosage over time (maximum 60ml).
  if (prescriptionType === "increasing") {
    return Math.min(initialDose + doseChange, 60);
  }

  // Reduce the dosage over time (minimum 0ml).
  if (prescriptionType === "reducing") {
    return Math.max(initialDose - doseChange, 0);
  }

  // Fallback value.
  return initialDose;
}

// Returns true if the supplied date is a UK bank holiday.
// The bank holidays are selected based on the year.

function isBankHoliday(date) {

  const year = date.getFullYear();
  const bankHolidays = {

    2026: [
      "2026-01-01", // New Year's Day
      "2026-04-03", // Good Friday
      "2026-04-06", // Easter Monday
      "2026-05-04", // Early May Bank Holiday
      "2026-05-25", // Spring Bank Holiday
      "2026-08-31", // Summer Bank Holiday
      "2026-12-25", // Christmas Day
      "2026-12-28"  // Boxing Day (substitute)
    ],

    2027: [
      "2027-01-01", // New Year's Day
      "2027-03-26", // Good Friday
      "2027-03-29", // Easter Monday
      "2027-05-03", // Early May Bank Holiday
      "2027-05-31", // Spring Bank Holiday
      "2027-08-30", // Summer Bank Holiday
      "2027-12-27", // Christmas Day (substitute)
      "2027-12-28"  // Boxing Day (substitute)
    ],

    2028: [
      "2028-01-03", // New Year's Day (substitute)
      "2028-04-14", // Good Friday
      "2028-04-17", // Easter Monday
      "2028-05-01", // Early May Bank Holiday
      "2028-05-29", // Spring Bank Holiday
      "2028-08-28", // Summer Bank Holiday
      "2028-12-25", // Christmas Day
      "2028-12-26"  // Boxing Day
    ]

  };

  const formattedDate = date.toISOString().split("T")[0];
  return bankHolidays[year]?.includes(formattedDate) || false;
}


// ---------------------------------------------------------
// Generates a 14-day prescription schedule using the
// information submitted from the Stage 1 form.
// ---------------------------------------------------------
function generateSchedule(formData) {

  // Ensure availableDays is always an array.
  const availableDays = Array.isArray(formData.availableDays)
    ? formData.availableDays
    : [formData.availableDays];

  const prescriptionType = formData.prescriptionType;

  // Determine which dosage field should be used.
  const initialDose =
    prescriptionType === "stabilisation"
      ? Number(formData.stabilisationDose)
      : Number(formData.initialDose);

  const changeAmount = Number(formData.changeAmount || 0);
  const changeEvery = Number(formData.changeEvery || 1);

  const schedule = [];

  // Use the selected start date from the form.
  const startDate = formData.startDate
    ? new Date(formData.startDate)
    : new Date();

  // Generate each day of the 14-day prescription.
  for (let i = 0; i < 14; i++) {

    const currentDate = new Date(startDate);
    currentDate.setDate(startDate.getDate() + i);

    // Convert the date into the weekday name.
    const dayName = currentDate.toLocaleDateString("en-GB", {
      weekday: "long",
    });

    // Calculate the planned dosage for this day.
    const dailyDose = getDailyDose(
      i,
      prescriptionType,
      initialDose,
      changeAmount,
      changeEvery
    );

    // Check whether the service user is available.
    const isAvailable = availableDays.includes(dayName);

    // Check whether the current date is a UK bank holiday.
    const bankHoliday = isBankHoliday(currentDate);

    schedule.push({
      dayNumber: i + 1,
      date: currentDate.toLocaleDateString("en-GB"),
      dayName,
      plannedDose: dailyDose,

      // Medication can only be collected if the service user
      // is available and the date is not a bank holiday.
      collectionDose: isAvailable && !bankHoliday ? dailyDose : 0,

      // Bank holidays are treated as unavailable collection days.
      isAvailable: isAvailable && !bankHoliday,

      note: bankHoliday
        ? "UK Bank Holiday"
        : isAvailable ? "Available" : "Unavailable",
    });


  }

  // ---------------------------------------------------------
  // If a service user is unavailable, move that day's
  // medication to the previous available collection day.
  // ---------------------------------------------------------
  for (let i = 0; i < schedule.length; i++) {

    if (!schedule[i].isAvailable) {

      const missedDose = schedule[i].plannedDose;

      schedule[i].collectionDose = 0;

      // Search backwards for the previous available day.
      for (let j = i - 1; j >= 0; j--) {

        if (schedule[j].isAvailable) {

          schedule[j].collectionDose += missedDose;

          schedule[i].note = schedule[i].isBankHoliday
            ? `UK Bank Holiday - ${missedDose}ml moved to previous available day`
            : `Unavailable - ${missedDose}ml moved to previous available day`;

          break;
        }
      }
    }
  }

  return schedule;
}

// ---------------------------------------------------------
// Receive the submitted form, generate the schedule,
// then display the results page.
// ---------------------------------------------------------
app.post("/calculate", (req, res) => {

  const schedule = generateSchedule(req.body);

  res.render("result", {
    schedule,
    prescriptionType: req.body.prescriptionType,
  });

});

app.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
});
