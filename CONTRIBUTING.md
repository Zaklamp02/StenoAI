# Contributing to Steno

Thank you for your interest in contributing to Steno! This guide will help you get started.

## Getting Started

Use the [Apple Silicon colleague quickstart](custom/COLLEAGUE_QUICKSTART.md).
Python 3.11, Node 24 LTS and Xcode Command Line Tools are required. The CLI is
bundled with PyInstaller; this repository is not an editable pip package.
Build the backend and native helpers before starting Electron.

## Development Workflow

### Making Changes

1. **Create a feature branch**
   ```bash
   git checkout -b feature/your-feature-name
   ```

2. **Make your changes**
   - Follow existing code style and patterns
   - Test your changes locally
   - Update documentation if needed

3. **Test your changes**
   ```bash
   # Test Python code
   python simple_recorder.py --help
   python -c "import src.audio_recorder, src.transcriber, src.summarizer"
   
   # Test Electron app
   cd app && npm start
   ```

4. **Commit and push**
   ```bash
   git add .
   git commit -m "Add your descriptive commit message"
   git push origin feature/your-feature-name
   ```

5. **Create a Pull Request**
   - Use the PR template to describe your changes
   - Focus on clear description and testing details
   - Be responsive to review feedback

### Code Style

**Python:**
- Follow PEP 8 guidelines
- Use type hints where appropriate
- Write docstrings for functions and classes
- Use `ruff` for linting: `ruff check .`

**JavaScript:**
- Use semicolons
- Use const/let instead of var
- Follow existing patterns in the codebase

### Testing

Before submitting a PR, please ensure:

- [ ] CLI functionality works: `python simple_recorder.py --help`
- [ ] Electron app starts: `cd app && npm start`
- [ ] No breaking changes to existing functionality

## Versioning

This project uses manual semantic versioning:

- Maintainers handle version bumps and releases
- Contributors focus on code quality, not versioning
- Releases are created manually using `npm version` commands

## Types of Contributions

### Bug Reports

When filing a bug report, please include:
- macOS version
- Steps to reproduce
- Expected vs actual behavior
- Error messages or logs
- Screenshots if applicable

### Feature Requests

For feature requests, please:
- Describe the problem you're trying to solve
- Explain your proposed solution
- Consider if this fits the project's scope and vision

### Code Contributions

We welcome contributions for:
- Bug fixes
- Performance improvements
- New features (please discuss in an issue first)
- Documentation improvements
- Test coverage improvements

### Documentation

Help improve our documentation:
- Fix typos or unclear instructions
- Add examples or clarifications
- Update outdated information

## Project Structure

```
stenoai/
├── app/                  # Electron desktop app
│   ├── main.js          # Main process
│   ├── preload.js       # Context-isolated IPC bridge
│   ├── renderer/        # React + Vite renderer (TypeScript)
│   └── package.json     # App dependencies
├── src/                  # Python backend
│   ├── audio_recorder.py    # Audio recording
│   ├── transcriber.py       # Whisper integration
│   ├── summarizer.py        # Ollama/LLM processing
│   └── models.py            # Data models
├── simple_recorder.py    # CLI interface
├── requirements.txt      # Python dependencies
└── CLAUDE.md            # Development instructions
```

## Getting Help

- Check existing [issues](https://github.com/Zaklamp02/StenoAI/issues), which are the project's backlog (labels such as `windows`, `linux`, `help wanted` and `maintainer wanted` mark good places to start)
- Create a new issue for bugs or feature requests
- Join discussions in the repository

## License

Contributions are accepted under the same [MIT License](LICENSE) as the rest of the project.

## Recognition

Contributors will be recognized in our releases and README. Thank you for helping make Steno better!