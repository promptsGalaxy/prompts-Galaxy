import { FaInstagram, FaTwitter, FaTelegram } from "react-icons/fa";

import {Link} from "react-router-dom";
import "../styles/Footer.css";

const Footer = () => {
  return (
    <footer className="footer">
      <div className="footer-container">
        <div className="footer-brand">
          <h2>
            MVR <span>PROMPTS</span>
          </h2>

          <p>
            Discover AI image and video prompts for your next creative idea.
          </p>

          <div className="socials">
            <a
              href="https://www.instagram.com/mvr_prompts?igsh=anBham9nc2h0Nmw3"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Instagram"
            >
              <FaInstagram />
            </a>

            <a
              href="https://t.me/veerendra90"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Telegram"
            >
              <FaTelegram />
            </a>

            <a
              href="https://x.com/MVR_Prompts"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="X (Twitter)"
            >
              <FaTwitter />
            </a>
          </div>
        </div>

        <div className="footer-links">
          <h3>Quick Links</h3>

          <Link to="/">Image prompts</Link>
          <Link to="/videos">Video prompts</Link>
          <Link to="/categories">Categories</Link>
          <Link to="/saved">Saved prompts</Link>
        </div>
        <div className="footer-links"><h3>Information</h3><Link to="/privacy-policy">Privacy policy</Link><Link to="/terms-of-service">Terms of service</Link><Link to="/data-deletion">Data deletion</Link></div>
      </div>

      <div className="footer-bottom">
        © {new Date().getFullYear()} MVR PROMPTS • All Rights Reserved.
      </div>
    </footer>
  );
};

export default Footer;
