import { motion, Variants } from 'framer-motion'
import { Sparkles, HeartHandshake, Mail, Bug, ShieldCheck } from 'lucide-react'
import { PolicyLinks } from './PolicyLinks'

export function FounderView() {
  const container: Variants = {
    hidden: { opacity: 0 },
    show: { opacity: 1, transition: { staggerChildren: 0.08 } }
  }
  const item: Variants = {
    hidden: { opacity: 0, y: 16 },
    show: { opacity: 1, y: 0, transition: { type: 'spring', stiffness: 280, damping: 24 } }
  }

  return (
    <div className="founderContainer">
      <motion.div variants={container} initial="hidden" animate="show">
        <motion.div variants={item} className="founder-hero">
          <img
            className="founder-hero-icon"
            src="/founder/app-icon.png"
            alt="Slice. PDF app icon"
            width={88}
            height={88}
          />
          <span className="eyebrow">About Slice</span>
          <h1 className="founder-hero-title">The story behind the slice.</h1>
          <span className="founder-version">Version 2.0</span>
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
              knowing that your files are processed on your own device and are never uploaded to us.
              Your documents are yours, from open to export.
            </p>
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

        <motion.section variants={item} className="founder-section founder-policies">
          <div className="founder-section-icon"><ShieldCheck /></div>
          <div className="founder-section-body">
            <h2>Policies &amp; support</h2>
            <p>
              Slice PDF Studio is operated by CH. Likhith Kumar. The tools are free to use, with no
              account. You can optionally support the project, and you can read exactly how we
              handle your documents, data and payments.
            </p>
            <PolicyLinks />
          </div>
        </motion.section>

      </motion.div>
    </div>
  )
}
