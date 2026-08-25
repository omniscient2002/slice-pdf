import { motion, Variants } from 'framer-motion'
import { Sparkles, ShieldCheck, Compass, BookOpen, Rocket, HeartHandshake, Mail, Bug } from 'lucide-react'

export function FounderView() {
  const container: Variants = {
    hidden: { opacity: 0 },
    show: { opacity: 1, transition: { staggerChildren: 0.08 } }
  }
  const item: Variants = {
    hidden: { opacity: 0, y: 16 },
    show: { opacity: 1, y: 0, transition: { type: 'spring', stiffness: 280, damping: 24 } }
  }

  const steps = [
    { icon: <Rocket />, title: 'Pick a tool', desc: 'Choose from 14 privacy-first PDF operations right from the home screen — no account, no sign-up.' },
    { icon: <Compass />, title: 'Add your files', desc: 'Upload, drag-and-drop, scan with your camera, or share a PDF straight from another app.' },
    { icon: <ShieldCheck />, title: 'Done — on device', desc: 'Every operation runs locally in your browser. Download or share the result; nothing ever leaves this device.' }
  ]

  const tools = [
    { title: 'Split & Merge', desc: 'Cut PDFs at exact points, extract pages, or combine many files into one.' },
    { title: 'Compress & Convert', desc: 'Shrink file sizes and convert to Word, Excel, PowerPoint, HTML, text, and images.' },
    { title: 'Edit & Organize', desc: 'Annotate, draw, and add text, then rotate, reorder, or delete pages.' },
    { title: 'Scan & OCR', desc: 'Capture paper with your camera and make it fully searchable with on-device OCR.' },
    { title: 'Protect, Sign & Stamp', desc: 'Encrypt with a password, draw signatures, flatten forms, and stamp watermarks.' },
    { title: 'Repair, Crop & Metadata', desc: 'Fix corrupted PDFs, trim margins, and view or edit document properties.' }
  ]

  return (
    <div className="founderContainer">
      <motion.div variants={container} initial="hidden" animate="show">
        <motion.div variants={item} className="founder-hero">
          <img
            className="founder-hero-icon"
            src="/founder/app-icon.png"
            alt="Slice PDF Studio app icon"
            width={88}
            height={88}
          />
          <span className="eyebrow">About Slice</span>
          <h1 className="founder-hero-title">The story behind the slice.</h1>
          <span className="founder-version">Version 1.0</span>
          <p className="founder-hero-subtitle">
            PDF tools should be fast, private, and free of account walls. Slice was built so your
            documents never have to leave your device.
          </p>
        </motion.div>

        <motion.section variants={item} className="founder-section founder-intent">
          <div className="founder-section-icon"><Sparkles /></div>
          <div className="founder-section-body">
            <h2>Project intent</h2>
            <p>
              Most PDF tools upload your files to a server, lock basic features behind a
              subscription, or need an internet connection to do the simplest job. Slice was built
              as a different answer: a complete PDF super suite that runs entirely on your own
              device.
            </p>
            <p>
              The intent is simple — <strong>privacy by default, power without compromise.</strong> Merge,
              split, compress, convert, edit, sign, scan, and repair your documents in seconds,
              knowing that no file, no text, and no metadata ever touches a remote server. Your
              documents are yours, from open to export.
            </p>
          </div>
        </motion.section>

        <motion.section variants={item} className="founder-section">
          <div className="founder-section-icon"><BookOpen /></div>
          <div className="founder-section-body">
            <h2>How to use it</h2>
            <div className="founder-steps">
              {steps.map((step, i) => (
                <div key={i} className="founder-step">
                  <div className="founder-step-icon">{step.icon}</div>
                  <h3>{step.title}</h3>
                  <p>{step.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </motion.section>

        <motion.section variants={item} className="founder-section">
          <div className="founder-section-icon"><Compass /></div>
          <div className="founder-section-body">
            <h2>What's inside</h2>
            <div className="founder-tool-grid">
              {tools.map((tool, i) => (
                <div key={i} className="founder-tool-card">
                  <h3>{tool.title}</h3>
                  <p>{tool.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </motion.section>

        <motion.section variants={item} className="founder-section founder-bug">
          <div className="founder-section-icon"><Bug /></div>
          <div className="founder-section-body">
            <h2>Report a bug</h2>
            <p>
              Found something broken while using the app or website? Tell us and it will be fixed
              in an upcoming release.
            </p>
            <div className="founder-contact">
              <a href="mailto:slice.pdf.india@gmail.com?subject=Slice%20Bug%20Report"><Mail size={16} strokeWidth={2.5} /> slice.pdf.india@gmail.com</a>
            </div>
          </div>
        </motion.section>

        <motion.section variants={item} className="founder-section founder-note">
          <div className="founder-section-icon"><HeartHandshake /></div>
          <div className="founder-section-body">
            <h2>A note from the founder</h2>
            <p>
              “I built Slice because I was tired of uploading sensitive documents to websites I
              didn't trust, just to rotate a page or shrink a file. I wanted a tool that respected
              the document, and the person holding it. I hope Slice gives you back a little of your
              time — and your privacy.”
            </p>
            <div className="founder-signature">
              <strong>CH.LIKHITH KUMAR</strong>
              <span className="founder-role">Founder, Slice PDF Studio</span>
            </div>
            <div className="founder-contact">
              <a href="mailto:slice.pdf.india@gmail.com"><Mail size={16} strokeWidth={2.5} /> slice.pdf.india@gmail.com</a>
            </div>
          </div>
        </motion.section>

      </motion.div>
    </div>
  )
}
