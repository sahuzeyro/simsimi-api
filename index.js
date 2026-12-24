// index.js (সংশোধিত: ক্যাশিং বজায় রেখে ব্যাকআপ যুক্ত করা হয়েছে)
import express from "express";
import cors from "cors";
import helmet from "helmet";
import boxen from "boxen";
import path from "path";
import { fileURLToPath } from "url";
import { startBackupScheduler } from './backup.js'; // ✅ নতুন ব্যাকআপ শিডিউলার

// ✅ Routes
import _sim from "./lib/sim.js";
import _teach from "./lib/teach.js";
import _list from "./lib/list.js";
import _edit from "./lib/edit.js";
import _delete from "./lib/delete.js";
import _baby from "./lib/baby.js";

// ✅ Custom log functions
import { logg, sim, teach } from "./src/log.js";

// 🔑 config.js থেকে ক্যাশ লোডিং এবং ডেটা ইমপোর্ট
import { loadCache } from './config.js'; 

const port = process.env.PORT || 30366;
const app = express();

// ✅ ES module fix for __dirname
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

console.logg = logg;
console.sim = sim;
console.teach = teach;

// 📌 অন্যান্য এক্সপ্রেস সেটআপ (অপরিবর্তিত)
app.use(helmet());
app.use(express.json());
app.use(cors());

// ✅ Serve static files from public/
app.use(express.static(path.join(__dirname, "public")));

// 📌 API Routes (অপরিবর্তিত)
app.get("/simsimi", _sim);
app.get("/teach", _teach);
app.get("/list", _list);
app.get("/edit", _edit);
app.get("/delete", _delete);
app.get("/baby", _baby);

// ❌ Global Error Handler (অপরিবর্তিত)
app.use((error, req, res, next) => {
  res.status(error.status || 500).json({
    code: error.status || 500,
    message: error.message || "Internal Server Error"
  });
});

// 🚀 Start Server: ডেটা লোড করার পর সার্ভার শুরু হবে
loadCache().then(isLoaded => {
    if (!isLoaded) {
        console.error("❌ Aborting server start due to data load failure.");
        return;
    }
    console.logg("✅ SimSimi data loaded into memory cache.");

    // ✅ ক্যাশ লোড নিশ্চিত হওয়ার পর ব্যাকআপ শিডিউলার শুরু করা
    startBackupScheduler(); 

    app.listen(port, function (err) {
        if (err) {
            console.error("❌ Failure To Launch Server");
            return;
        }

        console.logg(`✅ Listening On Port ${port}\n» ===== ULLASH SIMSIMI API ===== «`);
        console.logg(
            boxen("CYBER BOT COMMUNITY\n Code modified by ULLASH \n original author IMRAN", {
                padding: 1,
                margin: 1,
                borderStyle: "double",
                title: "SOURCE CODE",
                titleAlignment: "center",
                align: "center"
            })
        );
    });
});
