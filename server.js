const ARS = "100440000000"; // 096790000000
const useGong = true; // Whether the annc. should use a gong as a starter

// no config behind this point

// Requirements
const fs = require('fs');
const path = require("path");

// API vars
const baseApi = "https://warnung.bund.de/api31"
const dashApi = `${baseApi}/dashboard/${ARS}.json`;

// fake ahh databanks
const databankWID = [];
const databankCHtoK = [
    "chlor",
    "charakter",
    "chor",
    "chaos",
    "chronik",
    "chlorung",
    "chlorgehalt",
    "schutzchlorung",
];

// Making logs prettier

var errors = 0;
var warnings = 0;

const RED = "\x1b[31m"; // red
const YELLOW = "\u001b[38;2;253;182;0m" // yellow
const GREEN = "\x1b[32m"; // green
const RESET = "\x1b[0m"; // reset of color

const ErrorWarnung = RED + " ERROR]:";
const WarnungWarnung = YELLOW + " WARNING]:";
const Info = RESET + " INFO]:";
const Debug = RESET + " DEBUG]:";

async function log(msg, type, fatal, name) {
    var time = new Date().toISOString();
    var useGreen = false;

    if (typeof msg === "object") {
        useGreen = true;
    }

    const cmsg = useGreen ? (GREEN + JSON.stringify(msg)) : msg;

    if (type === 1) {

        if (errors >= 10 && !fatal) {
            console.log(`\x1b[35m${time}\x1b[0m ${ RED + "[" + "log" + ErrorWarnung} Too many errors in one minute; errors === ${errors} ${RESET}`);
            writeToFile (
                `${time} ${"[" + name + "FATAL ERROR]:"} Too many errors in one minute; errors === ${errors} ${RESET}`
            )
            process.exit(1);
        } else {
            errors++;
            await log(`Errors dont exceed one minute-limit,
         errors === ${errors}`, 4, false, "log");
            writeToFile (
                `${time} ${"[" + name + ErrorWarnung} ${cmsg}`
            )
        }

        console.log(`\x1b[35m${time}\x1b[0m ${ RED + "[" + name + ErrorWarnung} ${cmsg} ${RESET}`);
        if (fatal) {
            console.error(msg);
            writeToFile (
                `${time} ${"[" + name + "FATAL ERROR]:"} ${cmsg}`
            )
            process.exit(1);
        }
    }
    else if (type === 2) {
        if (warnings >= 100) {
            console.log(`\x1b[35m${time}\x1b[0m ${ RED + "[" + "log" + ErrorWarnung} Too many warnings in one minute; warnings === ${warnings} ${RESET}`);
            writeToFile (
                `${time} ${"[" + name + "FATAL ERROR]:"} Too many warnings in one minute; warnings === ${warnings} ${RESET}`
            )
            process.exit(1);
        } else {
            warnings++;
            await log(`Warnings dont exceed one minute-limit,
         warnings === ${warnings}`, 4, false, "log");
            console.log(`\x1b[35m${time}\x1b[0m ${YELLOW + "[" + name + WarnungWarnung} ${cmsg} ${RESET}`);
            writeToFile(
                `${time} ${"[" + name + WarnungWarnung} ${cmsg}`
            )
        }
    }
    else if (type === 3) {
        console.log(`\x1b[35m${time}\x1b[0m ${RESET + "[" + name + Info} ${msg} ${RESET}`);
        writeToFile(
            `${time} ${"[" + name + Info} ${cmsg}`
        )
    }
    else if (type === 4) {
        console.log(`\x1b[35m${time}\x1b[0m ${RESET + "[" + name + Debug} ${cmsg} ${RESET}`);
        writeToFile(
            `${time} ${"[" + name + Debug} ${cmsg}`
        )
    }
}

// Logging in txt files
const logDir = path.join(__dirname, "logs");
fs.mkdirSync(logDir, { recursive: true });

// removing color codes
function stripAnsi(str) {
    return String(str).replace(/\x1b\[[0-9;]*m/g, "");
}

function writeToFile(line) {
    try {
        const day = new Date().toISOString().slice(0, 10); // z.B. 2026-10-07
        const file = path.join(logDir, `niaslightLog-${day}.txt`);
        fs.appendFileSync(file, stripAnsi(line) + "\n");
    } catch (e) {
        log(`log file not accessible, error: ${e}`, 1, true, "writeToFile(line)");
    }
}

// Intervals

var AFactive = false;
function AutoFetch() {

    if (AFactive) {
        log("AAF already active, deactivating AAF", 4, false, "AutoFetch()");
        clearInterval(aaf)
    } else {
        log("AAF not active, activating AAF", 4, false, "AutoFetch()");
        aaf = setInterval(() => apiAutoFetch(), 15000);
        log("manual call of apiAutoFetch()", 4, false, "AutoFetch()");
        apiAutoFetch();
    }

}

// AAF (Automatic API Fetch)

async function apiAutoFetch() {
    await log("called", 4, false, "apiAutoFetch()");
    await log("calling apiReturnID()", 4, false, "apiAutoFetch()");

    const wid = await apiReturnID();

    if (wid === 0) {
        await log("no warnings issued", 3, false, "apiAutoFetch()");
        return;
    } else if (wid === "neterr") {
        await log("not continuing due to NetworkError", 2, false, "apiAutoFetch()");
        return;
    }

    await log(`warning id: ${wid}`, 4, false, "apiAutoFetch()");
    await log(`calling apiReturnInfo(id)`, 4, false, "apiAutoFetch()");

    const wInfo = await apiReturnInfo(wid);
    if (wInfo[0] === "neterr" ) {
        await log("not continuing due to NetworkError", 2, false, "apiAutoFetch()");
        return;
    }

    var msgType = wInfo[0];
    var severity = wInfo[1];
    var area = wInfo[2];
    var headline = wInfo[3];
    var sender = wInfo[4];
    var instruction = wInfo[5];
    var references = wInfo[6];

    const rid= references.split(',')[1];

    await log(`checking for references`, 4, false, "apiAutoFetch()");
    if (await checkReferences(rid)) {
        await delReferences(rid);
    }
}

async function apiReturnID() {
    await log("called", 4, false, "apiReturnID()");

    var wid = null;

    const response = await fetch(dashApi);
    if (!response.ok) {
        await log(`NetworkError, response not ok; response: ${response.status}`, 1, false, "apiReturnID()");
        return "neterr";
        // not crashing because ARS already checked so it should be networkerr; it should handle networkerr (hopefully)
    }
    const data = await response.json();
    if (data.length === 0) {
        return 0;
    } else {
        wid = await data[0].id;
        return wid;
    }
}

async function apiReturnInfo(id) {
    await log("called", 4, false, "apiReturnInfo()");

    var msgType = null;
    var severity = null;
    var area = null;
    var headline = null;
    var sender = null;
    var instruction = null;
    var references = null;

    const generalInstructions =
        "Falls Seh-renen der Warnung der Bevölkerung heulen, welche einen auf- und abschwellenden Heulton erzeugen, befolgen Sie folgende Schritte.\n" +
        "Suchen Sie ein Gebäude auf. Schließen Sie Fenster und Türen. Deaktivieren Sie, falls möglich, alle Klimaanlagen und Lüftungen. Schalten Sie Rundfunkgeräte ein. Beachten Sie Meldungen von Warn-Apps. Befolgen Sie Anweisungen der Behörden. Informieren Sie Ihre Nachbarn. Bitte benutzen Sie nur Notrufleitungen für Notfälle.\n" +
        "Falls Seh-renen Entwarnung heulen, welche einen Dauerton von 60 Sekunden erzeugen, ist diese oder eine andere Warnung aufgehoben."

    const infoApi = `${baseApi}/warnings/${id}.json`

    const response = await fetch(infoApi);
    if (!response.ok) {
        await log(`NetworkError, response not ok; response: ${response.status}`, 1, false, "apiReturnInfo()");
        return ["neterr"];
        // not crashing because ARS already checked so it should be networkerr; it should handle networkerr (hopefully)
    }
    const data = await response.json();
    msgType = data.msgType ? data.msgType : null;
    sender = data.info[0].senderName ? data.info[0].senderName : "Bundesamt für Bevölkerungsschutz und Katastrophenhilfe";
    severity = data.info[0].severity ? data.info[0].severity : null;
    area = data.info[0].area ? data.info[0].area[0].areaDesc : null;
    headline = data.info[0].headline ? data.info[0].headline : null;
    instruction = data.info[0].instruction ? data.info[0].instruction : generalInstructions;
    references = data.references;

    // Cleaning stuff

    var cleanInstructions = instruction
            .replace(/(<br\s*\/?>)+/gi, " ")
            .replace(/\*{3,}/g, "")
            .replace(/\s{2,}/g, " ")
            .replace(/-/g, " ")
            .trim();

    var cleanArea = null;
    if (area) {
        cleanArea = area
            .replace(/(<br\s*\/?>)+/gi, " ")
            .replace(/\*{3,}/g, "")
            .replace(/\s{2,}/g, " ")
            .trim();
    }

    headline = await replaceCh(headline);
    cleanInstructions = await replaceCh(cleanInstructions);
    cleanArea = await replaceCh(cleanArea);
    sender = await replaceCh(sender);

    const expInfo = [msgType, sender, severity, cleanArea, headline, cleanInstructions, references];
    const saveExpInfo = {
        msgType: msgType,
        sender: sender,
        severity: severity,
        cleanArea: cleanArea,
        headline: headline,
        cleanInstructions: cleanInstructions,
        references: references
    };
    await log(saveExpInfo, 4, false, "apiReturnInfo()");

    return expInfo;
}

// Convert "ch" to "k" cuz tts being silly sometimes

function replaceCh(text) {
    var words = text.split(" ");

    for (var i = 0; i < words.length; i++) {
        if (databankCHtoK.includes(words[i].toLowerCase())) {
            words[i] = words[i].replace(/sch/gi, "§");
            words[i] = words[i].replace(/ch/gi, "k");
            words[i] = words[i].replace(/§/g, "sch");
        }
    }

    return words.join(" ");
}

// Check if ARS correct

async function arsCheck(){
    await log("called", 4, false, "arsCheck()");
    await log(`dashApi: ${dashApi}`,4, false, "arsCheck()");

    const response = await fetch(dashApi);

    if (!response.ok) {
        await log(`response not ok, response: ${response.status}`, 1, true, "arsCheck()");
        return false;
    }

    const data = await response.json();
    await log(`response data: {${data}}`, 4, false, "arsCheck()");
    return true;
}

// check for refrencing warnings
async function checkReferences(id) {
   await log("called", 4, false, "checkReferences(id)");
   if (databankWID.includes(id)) {
       await log("reference found", 4, false, "checkReferences(id)");
       return true;
   } else {
       await log("reference not found", 4, false, "checkReferences(id)");
       return false;
   }
}

// delete old warnings if refrenced
async function delReferences(id) {
    await log("called", 4, false, "delReferences(id)");

    var element = databankWID.indexOf(id)
    if (element >= 0) {
        databankWID.splice(element, 1);
        await log(`deleted databankWID element: ${element}, new PlayList:`, 4, false, "delReferences(id)");
    } else {
        await log(`cant delete databankWID element: ${element}; databankWID is empty: {${databankWID}}`, 1, false, "delReferences(id)");
    }
}

// Start YEASSSSS
async function start() {
    // log logo
    console.log(fs.readFileSync("logo.txt", "utf8"));

    // check if ARS is ava. if not quit
    if (await arsCheck()) {
        await log("arsCheck() ok, continuing", 4, false, "start()");
    } else {
        await log("arsCheck() not ok, stopping", 1, true, "start()");
    }

    await log("calling AF", 4, false, "start()");
    AutoFetch();
}

process.on('uncaughtException', async (err) => {
    await log(err, 1, true, "nodejs");
});

process.on('unhandledRejection', async (reason) => {
    await log(reason, 1, true, "nodejs");
});

writeToFile ("--- NEW PROCESS STARTED ---");
writeToFile ("--- CALLING start() ---");
start();
