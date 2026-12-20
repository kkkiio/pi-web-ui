Feature: Ask Pi for a progress update
  @p0
  Scenario: Request an update without sending a draft or stopping work
    Given a git workspace
    And Pi checks the project in two steps
    When I open Pi Web UI
    And I send "Check this project."
    And I prepare an illustrated draft while Pi is working
    And I ask for a progress update from two windows
    Then the illustrated draft is still in the composer
    And I see one progress update while Pi continues working
    And the transcript shows "The project check is complete."
    When I reload Pi Web UI
    Then the progress update remains visible
